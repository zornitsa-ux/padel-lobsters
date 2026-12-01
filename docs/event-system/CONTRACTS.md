# Event system: contracts

Interfaces the tasks in [`PLAN.md`](./PLAN.md) build. Design in
[`DESIGN.md`](./DESIGN.md).

## C-1 Database: end and finished

```sql
-- Start, as today, but a missing time means 19:00 (was 00:00).
public.tournament_start_ts(input_tournament_id uuid) returns timestamptz

-- start + coalesce(duration, 90) minutes. Null when the event has no date.
public.tournament_end_ts(input_tournament_id uuid) returns timestamptz

-- status = 'completed' or input_now >= tournament_end_ts. With no date, only
-- status = 'completed' finishes it. A blank time counts as missing.
private.event_finished(input_tournament_id uuid, input_now timestamptz default now()) returns boolean
```

- `stable`, `security definer` like `tournament_start_ts`, `search_path` set,
  no grants to `anon` or `authenticated` (internal helpers, as
  `tournament_transfers_closed`).
- Readers in DESIGN §3 call `private.event_finished` instead of reading
  `status`. Set-based readers (deletion summaries; `has_played_night` until
  EV7) may inline the same expression through `tournament_end_ts` for speed;
  the DB test checks they agree.

## C-2 Client: end and finished

In `src/features/events/eventFinished.ts`, re-exported by `eventPhase.ts`:

```ts
export function eventEndMs(t: {
  date?: string | null
  time?: string | null
  duration?: number | null
}): number | null
export function isEventFinished({
  tournament,
  now,
}: {
  tournament: OverTournament
  now?: Date
}): boolean
```

- `eventEndMs` = `tournamentStartMs(t)` + (`duration ?? DEFAULT_EVENT_DURATION_MINUTES`) minutes.
- `isEventFinished` = `status === 'completed'` or `now >= eventEndMs`.
- `isRosterLocked`: a rated preset locks when ratings are applied, any other
  when finished (EV-D3).
- `isEventOver` is renamed `isEventFinished` at every caller; no alias left.

## C-3 Presets

`src/features/events/presets.ts`:

```ts
export type EventPreset = {
  id: 'americano' | 'king_of_the_court' | 'signup_only'
  format: 'lobster_matching' | 'king_of_court' | 'signup_only'
  entry: 'individual' | 'team' // the stored entry_mode values
  play: 'rounds_drawn_up_front' | 'not_recorded' | 'none'
  scoring: 'points_per_match' | 'final_placings' | 'none'
  standingsShown: 'on_reveal' | 'on_save' | 'none'
  ratings: 'on' | 'off'
  oscars: boolean
}

export const PRESETS: readonly EventPreset[] // Americano, King of the Court, Signup only
export function presetFor({ format }: { format?: string | null }): EventPreset
export const recordsMatches: ({ format }) => boolean // play === 'rounds_drawn_up_front'
export const hasSchedule: ({ format }) => boolean // play !== 'none'
export const ratingsOn: ({ format }) => boolean
export const revealsStandings: ({ format }) => boolean // standingsShown === 'on_reveal'
export const savesPlacings: ({ format }) => boolean // scoring === 'final_placings'
export const ranksEntries: ({ format }) => boolean // scoring !== 'none'
export const runsOscars: ({ format }) => boolean // oscars
```

`src/lib/formatLabels.ts` (no imports; the `api/` functions load it):

```ts
export const PRESET_FORMAT_LABELS // the form's name per preset format
export const formatLabel: (format: string) => string // '' for signup_only
```

- `presetFor` falls back to Americano for an unknown or missing format, as
  `formatOption` does today.
- `AMERICANO`, `KING_OF_THE_COURT` and `formatOption` in `eventFormat.ts` read
  from `PRESETS` (format and entry mode stay where the form expects them).
- `formatLabel` is what players see. It returns `''` for a format they aren't
  shown (Signup only, EV-D9), and every caller drops its format line, badge or
  pill on `''`. The form uses `formatOptionLabel`, which names every preset.

## C-4 Shared cases

`supabase/tests/event_finished_cases.json`, read by both sides, as
`anonymised_name_cases.json` is: `{ "cases": [ { name, date, time, duration,
status, now, finished } ] }`, with `now` an ISO instant with offset. At least:

- before the end, at the end exactly (finished), one minute after;
- missing time (19:00), missing duration (90), both missing;
- `completed` before the end (finished);
- an end after midnight (start 23:00, 120 minutes);
- the last Sunday of October and of March (clock change);
- no date (never finished).

- **Client:** a vitest suite runs every case through `isEventFinished`, with
  `process.env.TZ = 'Europe/Amsterdam'` set at the top of the file (the
  client parses the start in local time).
- **Database:** `supabase/tests/event_finished.sh` inserts each case as a
  tournament inside one rolled-back transaction and checks
  `private.event_finished(id, now)`.

## C-5 To-dos

`src/features/events/eventTodos.ts`, pure:

```ts
export type EventTodoId = 'enter_scores' | 'apply_ratings' | 'reveal_standings' | 'save_placings'
export type EventTodo = { id: EventTodoId; required: boolean; done: boolean }

export function eventTodos({ tournament, matches, hasFinalStandings }: {...}): EventTodo[]
export function isWrappedUp({ tournament, matches, hasFinalStandings, now }: {...}): boolean

export type EventToWrapUp<T> = { tournament: T; openTodos: EventTodo[] }
export function eventsToWrapUp<T extends WrapUpTournament>({ tournaments, matches, now }: {
  tournaments: readonly T[]
  matches: readonly WrapUpMatch[] // PhaseMatch & { tournamentId }
  now?: Date
}): EventToWrapUp<T>[]
```

- Rows follow DESIGN §5. Oscars and raffle stay in `runOfShowSteps`, which
  reads `eventTodos` for the steps they share.
- `isWrappedUp` = `isEventFinished` and every required to-do done.
- `eventsToWrapUp`: the finished events `isWrappedUp` leaves out, each with
  its open required to-dos in to-do order, newest (latest end) first.

## C-6 Standings visibility

```ts
export function resultsWithheld({ tournament, isAdmin }): boolean
```

- Not admin, the preset reveals standings (`revealsStandings`), and
  `resultsSharedAt` not set. Independent of `status` and of the clock.
- `resultsPhase` had no caller outside its tests and is removed.

## C-7 Result code `event_finished`

`register_for_tournament` and `register_team_for_tournament` answer
`event_finished` when a non-admin signs up after the end (`private.caller_is_admin()`
decides who's an admin). The client shows the existing "This event has
already finished."

## C-8 Replace a no-show

```sql
public.admin_replace_player(
  input_tournament_id uuid,
  input_out_player_id uuid,
  input_in_player_id uuid default null, -- a member
  input_guest_name text default null    -- or a guest's first name
) returns table(status text, in_player_id uuid, replaced_matches integer, no_show boolean)
```

- Admin only (`require_admin`). Sets `app.audit_source` to
  `admin_replace_player`. Granted to `authenticated` and `service_role`.
- **A saved score:** `private.match_scored(completed, score1, score2)`:
  `completed` is true, or either score is set. The app saves both scores with
  `completed = true` in one write (`ScoreEntry`), so in practice this is the
  client's `isMatchScored`; a row half set by hand also counts as scored and
  stays with its players.
- **Result codes**, checked in this order. Every refusal writes nothing.

| `status`                | When                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid_input`         | the event or player out missing, or not exactly one of a member and a guest name                                                              |
| `not_found`             | no such event                                                                                                                                 |
| `no_matches`            | the event's preset records no matches (any format but `lobster_matching`)                                                                     |
| `ratings_applied`       | `status = 'completed'`, or a `tournament` rating event exists for it                                                                          |
| `not_locked`            | before the lock (`private.event_locked`, C-9): the registration list is still in charge                                                       |
| `not_registered`        | the player out has no `registered` row (waitlisted, cancelled or never signed up)                                                             |
| `not_in_unscored_match` | the player out is in no unscored match                                                                                                        |
| `invalid_member`        | the member in isn't an active account (deleted, placeholder, inactive, guest or unknown)                                                      |
| `member_needs_level`    | the member in has no level (`private.needs_levelling`), as a spot or a transfer would refuse                                                  |
| `already_in_round`      | the member in is in any match, scored or not, of a round the player out has an unscored match in                                              |
| `invalid_name`          | the guest name is blank, over 100 characters or reserved (`private.is_reserved_name`)                                                         |
| `replaced`              | done: `in_player_id` is the member or the new guest, `replaced_matches` how many matches moved, `no_show` whether the registration was marked |

- **On `replaced`:** a guest is created (`status = 'guest'`, the name trimmed
  with inner spaces collapsed, no email). `array_replace` swaps the player
  out for the player in, in the event's unscored matches only. If no match of
  the event still has the player out, `no_show_at` is set (kept if already
  set). No registration, payment, waitlist or capacity change.
- **Team level:** in each moved match, the level of the team the player in
  joins is cleared (null); the other team's stays. The database doesn't know
  the sub's level, and the old value was the player out's.
- **Concurrency:** locks the event row, so replaces and transfers in one
  event run one after the other. A schedule save takes no lock: if the
  matches were redrawn between the checks and the swap and nothing moved, it
  raises `schedule_changed` and changes nothing.
- **Limits:** only a registered player can be replaced, so a sub who leaves
  can't be (Jon's rule; revisit if it happens). Nothing clears the no-show
  mark. A full redraw on the night isn't planned for (EV-D11): it would
  draw from the registrations again.

### Nobody twice in a round

`matches_one_place_per_round`, a deferred constraint trigger on `matches`,
raises `player_twice_in_round` at commit when a player is in two places in
one round of an event. Subs hold no registration, so a transfer's own check
can't see them; this covers transfers, replaces and schedule saves alike.
Production had no such round when it was added.

### Guest status

- `players.status = 'guest'`. No auth user (`ensure_auth_user_for_player`
  skips it), no email.
- `registrations_refuse_guest` raises `player_is_guest` on any `registered`
  or `waitlist` row for a guest.
- `signup_name_match` never matches a guest.
- `players_guest_status_fixed` raises `guest_status_fixed` when a status
  changes into or out of `guest`, other than to `deleted`: a guest made active
  would have no auth user. Linking a guest to an account is later work.

### `registrations.no_show_at`

`timestamptz`, null by default. Set only by `admin_replace_player`. Says the
player didn't play; the row stays `registered` and keeps its payment status.

## C-9 The lock

```sql
-- start - 12 hours <= input_now. No start time counts as locked, as
-- tournament_transfers_closed does.
private.event_locked(input_tournament_id uuid, input_now timestamptz default now()) returns boolean
```

- `stable`, `security definer`, `search_path` set, no grants to `anon` or
  `authenticated`.
- The same line as `public.tournament_transfers_closed`. EV12 moves every
  reader of the lock onto `event_locked` and gates the registration list on
  it (EV-D12).
- Client (EV12): `isEventLocked({ tournament, now })` beside `isEventFinished`,
  tested against shared cases, as C-4.

## C-10 Mexicano preset (EV15)

`presets.ts` gains:

```ts
export const MEXICANO_PRESET = {
  id: 'mexicano',
  format: 'mexicano',
  entry: 'individual',
  play: 'drawn_each_round',
  scoring: 'points_to_24',
  standingsShown: 'live',
  ratings: 'off',
  oscars: true,
} as const satisfies EventPreset

export const recordsMatches // play is 'rounds_drawn_up_front' or 'drawn_each_round'
export const drawsEachRound: ({ format }) => boolean // play === 'drawn_each_round'
export const maxMatchTotal: ({ format }) => number | null // 24 for points_to_24, else null
```

- `EventPreset` widens: `play` adds `'drawn_each_round'`, `scoring` adds
  `'points_to_24'`, `standingsShown` adds `'live'`. `ranksEntries` and
  `revealsStandings` need no change (`'live'` isn't `'on_reveal'`).
- `playsOnCourt` adds `'drawn_each_round'` to `PLAYED_ON_COURT` (the
  calendar's "See you on court!").
- `showsStandingsLive: ({ format }) => boolean` (`standingsShown === 'live'`)
  opens the Results tab from the first scored match (`anyResultsRevealed` /
  `visibleEventTabs`).
- `FORMAT_OPTIONS` (`eventFormat.ts`) leaves Mexicano out until EV16 adds
  it: the preset exists before the draw does.
- **Database:** `tournaments_format_check` allows `mexicano`;
  `tournaments_mexicano_is_individual` keeps it solo. A SQL helper
  `private.records_matches(format text) returns boolean` (format in
  `lobster_matching`, `mexicano`, or null) replaces the `lobster_matching`
  tests in `admin_replace_player` (`no_matches`) and `change_team_partner`
  (EV12), so Replace works on a Mexicano. A null format counts as Americano,
  as the client's `presetFor` and EV12's `change_team_partner` already read
  it: Replace on a null-format event stops answering `no_matches`, on
  purpose. The DB test covers it.

## C-11 The draw (EV16)

`src/features/events/mexicano/drawRound.ts`, pure:

```ts
export function drawRound(input: {
  round: number // 1-based
  inPlayerIds: string[] // who's in, after the organizer's ticks
  courts: string[] // the event's court names, in order
  levels: Record<string, number> // mu, from toPlayerInput (EV-D16)
  standings: MexicanoStanding[] // C-14 order; empty for round 1
  sitCounts: Record<string, number> // sit-outs so far, from the runs
  satLastRound: string[] // from the last run
  seed: number
}): MexicanoDraw

export type MexicanoDraw = {
  round: number
  seed: number
  inPlayerIds: string[]
  sitters: string[]
  courts: { court: string; team1: [string, string]; team2: [string, string] }[]
}
```

- Courts used: `min(courts.length, floor(in / 4))`; the rest sit.
- Sitters: fewest `sitCounts` first; anyone in `satLastRound` only when
  there's no other way; ties by the seeded shuffle (`createRng(seed)` from
  the matchmaker's `rng.ts`).
- Order of the players who play: round 1 by `levels` (high first); later by
  `standings` (a player with no scored match counts as the field's average
  there, EV-D20), then level, then the shuffle (EV-D21). A player missing from `levels`
  (a guest) counts as the median of the levels given. Cut into fours, the
  first four on `courts[0]`. In each four: 1st and 4th against 2nd and 3rd.
- Deterministic: the same input gives the same draw. Seed:
  `hashSeed(`${tournamentId}:${round}`)`.

## C-12 The run record (EV16)

One `schedule_runs` row per saved round, through the RPC in C-13:
`config = { "format": "mexicano", "round": N }`, `seed` as drawn, `report` =
the `MexicanoDraw` as saved, after any swaps (who was in, the courts, and
the sitters the server works out). The next round's list and sit counts are
read from these rows.

## C-13 Saving a round (EV16)

```sql
public.admin_save_mexicano_round(input_tournament_id uuid, input_draw jsonb)
  returns table(status text, round integer)
```

- Admin only; `app.audit_source` = `admin_save_mexicano_round`. Locks the
  event row.
- Refusals, in order: `not_found`; `not_mexicano` (format); `not_locked`
  (C-9); `wrong_round` (N isn't one more than the highest saved round);
  `round_unscored` (a match of round N-1 isn't scored, `private.match_scored`);
  `invalid_draw` (a court not of four distinct players; a player on court
  who isn't in `inPlayerIds`; a player in `inPlayerIds` who isn't
  registered and isn't in the event's matches).
- The server sets `sitters` to `inPlayerIds` minus the players on court
  before it records the run, so a swap with a sitter can't leave the record
  wrong.
- On `saved`: inserts round N's matches (`completed = false`) and the run
  row in one transaction. `matches_one_place_per_round` and
  `matches_refuse_before_lock` (C-9) still hold.
- The client broadcasts the schedule after a save (`broadcastSchedule`), as
  `saveMatches` callers do.

## C-14 Mexicano standings (EV15)

`src/lib/standings.ts` gains `computeMexicanoStandings(tournamentId,
matches, playerIds)`, beside `computeTournamentStandings`: the same rows
(`played`, `won`, `lost`, points for and against) plus `average` and
`winShare`, sorted by `average`, then `winShare` (a draw is half a win),
then head to head: only matches where the two were on opposite sides
count, and two who never met stay tied. A player with no scored match
sits last, unranked, until they play (EV-D20). Scores and the Results tab pick the function by preset
(`scoring === 'points_to_24'`).
