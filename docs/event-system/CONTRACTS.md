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
  `private.event_locked`).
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
- `isRosterHidden`: the registration list is put away when a rated preset's
  ratings are applied, or when any other preset finishes. Edits stop earlier,
  at the lock (`isEventLocked`, C-9).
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

Superseded by C-9 (EV-D12): signups now close at the lock for everyone and
answer `registration_closed`. Nothing answers `event_finished` any more.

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
  draw from the registrations again. A guest typed by mistake stays a guest
  row with no matches; fixed by hand if ever needed.
- **Client (EV14):** the admin's registration list on the Info tab, from the
  lock, offers Replace for each registered player still in a match with no
  result by the server's rule (`holdsResult` = `private.match_scored`), with
  active members free in that player's remaining rounds as subs
  (`replaceOptions.ts`, `ReplacePanel`, `useReplacePlayer`). The page joins
  the event's live channel while Replace is on offer, so the broadcast
  reaches everyone. The raised codes
  (`schedule_changed`, `player_twice_in_round`) come back as statuses
  (`replaceQueries.ts`). After a replace the matches, registrations and
  roster are refetched and the schedule is broadcast.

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
- The same line `public.tournament_transfers_closed` drew; EV12 moved every
  reader onto `event_locked` and dropped the old function.

### What the lock closes (EV12)

Checked on every call, for players and admins alike. From the lock a player
changes nothing (EV-D12, Jon 1 Dec). A refusal writes nothing, except that
answering an offer, or an admin force-accepting one, closes it
(`auto_closed`, as before EV12).

| RPC                                                                                                                                                                    | From the lock                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `register_for_tournament`                                                                                                                                              | `registration_closed` (also once finished, so a `completed` event too)                                    |
| `register_team_for_tournament`                                                                                                                                         | `registration_closed`                                                                                     |
| `cancel_registration`, `promote_waitlist_registration`                                                                                                                 | `registration_closed`                                                                                     |
| `admin_cancel_team`, `admin_promote_team`                                                                                                                              | `registration_closed`                                                                                     |
| `create_transfer`, `respond_to_transfer` (accept or decline), `cancel_transfer` (the player's own offer), `admin_force_accept_transfer`, `admin_transfer_registration` | `transfers_closed`                                                                                        |
| `respond_to_team_invite` (accept or decline)                                                                                                                           | `registration_closed`                                                                                     |
| `get_my_team_invites`                                                                                                                                                  | leaves the invite out: it can't be answered                                                               |
| `cancel_my_team`                                                                                                                                                       | `cancel_closed`                                                                                           |
| `change_team_partner`                                                                                                                                                  | `change_closed`, except an admin on a preset with no matches (King of the Court), where it is the replace |
| `delete_my_account`, `admin_delete_account`                                                                                                                            | `in_live_event`, until the event is finished (`private.in_live_event` reads the lock)                     |

- **Stays open to admins:** Replace (`admin_replace_player`, C-8), the King
  of the Court partner change, cancelling a pending offer
  (`admin_cancel_transfer`), payments. An admin's King of the Court partner change from
  the lock inserts the new partner accepted (`accepted_at = now()`); before
  the lock they accept as before.
- **Stays open to players:** `set_registration_payment` (Principle 6).
- **Display from the lock:** a team whose partner never accepted shows as
  registered (no waiting line), since nobody can accept from then on.
- **Limit, fixed by hand:** moving an event's start later after its schedule
  is saved puts it back before the lock, with the old schedule still there
  (the trigger refuses deleting it). Only an emergency does this (Jon, 1 Dec).
- **No schedule before the lock:** `matches_refuse_before_lock`, a trigger
  before insert or delete on `matches`, raises `not_locked`. A save deletes
  then inserts, so a refused save leaves the schedule as it was; `saveMatches`
  throws on either refusal. Updates (scores, Replace) stay open, and deleting
  the event still cascades to its matches.

### Client

In `src/features/events/eventFinished.ts`, re-exported by `eventPhase.ts`:

```ts
export function eventLockMs({ tournament }): number | null // start - 12 hours
export function isEventLocked({ tournament, now }): boolean // no date: locked
```

- Shared cases: `supabase/tests/event_locked_cases.json`, run through
  `isEventLocked` (vitest, `TZ = Europe/Amsterdam`) and through
  `private.event_locked` (`supabase/tests/event_locked.sh`), as C-4.
- `registrationClosesLine` (`registrationCloses.ts`): "Registration closes
  <day>, <time>" before the lock, "Registration closed" from it.
