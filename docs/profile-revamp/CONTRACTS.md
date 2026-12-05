# Profile revamp: contracts

Interfaces the tasks build against. Design in [`DESIGN.md`](./DESIGN.md).
Everything in C-1 to C-4 is pure, lives in `src/features/profile/`, and is
memoised per player by its hook.

## C-1 The record

```ts
type EntryResult =
  | {
      kind: 'placed'
      place: number
      of: number
      won: number
      lost: number
      draws: number
      games: number | null
    }
  | { kind: 'played'; won: number; lost: number; draws: number } // W–L 0–0 when no matches are recorded

type EventEntry = {
  source: 'event'
  eventId: string
  date: string // event date, ISO
  name: string
  presetId: EventPreset['id']
  result: EntryResult
  playedWith: { playerId: string; as: 'partner' | 'opponent'; matches: number }[]
}

type LeagueEntry = {
  source: 'league'
  leagueId: string
  name: string
  partnerId: string
  division: string
  group: string | null
  groupPlace: number | null
  furthest: 'group' | 'gold_semi' | 'silver_semi' | 'gold_final' | 'silver_final' | 'champion'
  won: number // every played stage
  lost: number
}

export function buildPlayerRecord({
  playerId,
  tournaments,
  registrations,
  matches,
  teamResults,
  players,
  now,
}): { events: EventEntry[]; totals: RecordTotals } // newest first

type RecordTotals = {
  events: number
  formats: number
  matches: { won: number; lost: number; draws: number } // events that record matches
  games: { for: number; against: number } | null // addsMatchPointsToStats presets only
}
```

- An event counts when `isEventFinished` and the player is in
  `eventParticipantIds` (C-15).
- `kind: 'placed'` only when the place is visible to members: standings
  revealed (`resultsSharedAt`) for `revealsStandings` presets, at once for
  live and on-save presets. `place` and `of` come from `placingIn` or the
  saved team placing.
- `won`, `lost`, `draws` count the player's scored matches (`isMatchScored`)
  in that event. `games` is the point difference, set only where
  `addsMatchPointsToStats`.
- `playedWith` leaves out guests and non-selectable players.
- `seasonSummary({ record, year })` filters `events` by date and recomputes
  `RecordTotals`.
- The league is read separately: `fetchLeagueTeamsForPlayer({ playerId })`
  reads `league_teams` where `player1_id` or `player2_id` is the player, for
  leagues past `draft`, then those leagues' matches.
  `playerLeagueRecord({ teams, matches, playerId })` returns `LeagueEntry[]`.
  W–L counts every played stage; `getTeamRecord` (group stage only) isn't
  used for it.

## C-2 What other members see

```ts
export function publicRecord({ record, now }): {
  events: number
  matches: { won: number; lost: number; total: number } | null // null under 10 matches
  bestFinish: { place: number; of: number } | null // null under 10 matches
  recent: PublicEntry[] // latest 3, all time
}

type PublicEntry = {
  eventId: string
  date: string
  name: string
  presetId: EventPreset['id']
  place: { place: number; of: number } | null // null: "played"
}
```

- The window is the last 3 months before `now`, by event date.
- Under 10 matches in the window, `matches` and `bestFinish` are null and the
  card shows events only. No win % anywhere in this shape.
- `recent` carries no W–L and no `playedWith`: under 10 matches those would
  give away what `matches: null` hides, and who someone played with is the
  viewer's own business only (C-3).

## C-3 You and them

```ts
export function sharedWith({ viewerId, otherId, record, upcoming, leagues }): {
  events: number
  asPartner: number // matches
  asOpponent: number // matches
  last: { eventId: string; name: string; date: string } | null
  nextTogether: { eventId: string; name: string; date: string } | null
  leaguePartner: { leagueId: string; name: string } | null
} | null // null when nothing is shared
```

Built from the viewer's own record (C-1), their upcoming registrations and
their league entries. `played together` counts on Community use `events`.

## C-4 Partner and opponent records

```ts
export function partnerRecords({ stats, players }): {
  partners: { playerId: string; matches: number; won: number; lost: number; draws: number }[]
  opponents: { playerId: string; matches: number; won: number; lost: number; draws: number }[]
}
```

- Built on `buildPlayerStats` (`partners`, `h2h`): no second tally.
  `buildPlayerStats` counts `isMatchScored` matches (PLAN, PF3 notes).
- Sorted by matches, then won. Non-selectable players left out.
- Rendered only on `/account/profile`.

## C-5 First-timers in upcoming events

```sql
public.first_event_players()
returns table (player_id uuid, tournament_id uuid)
```

- `stable`, `security definer`, `search_path` set. Execute granted to
  `authenticated` only; nothing to `anon`.
- Rows: a registration with `status = 'registered'` and no `no_show_at`, in
  an event not yet finished (`not private.event_finished`), for an active
  member (`status = 'active'`) who hasn't taken part yet.
- **Taken part** (`private.has_taken_part(player_id)`): in
  `private.event_participants` of an event where `private.event_finished`
  holds, in any format, or a `seed` rating event (members from before the
  app). It doesn't wait for ratings, and doesn't read `has_played_night`.
- One row per player per upcoming event. The client reads it once
  (`useFirstEventPlayers`, 5 min stale time) and asks `isFirstTimer(id)`.
  Their first event's date is the earliest row's event date.
- A missing function (`PGRST202`, before `npm run release`) reads as no
  first-timers.

## C-6 Routes

| Path                  | What                            |
| --------------------- | ------------------------------- |
| `/account/profile`    | your profile; protected         |
| `/community/:id`      | someone else's profile          |
| `/community/<own id>` | redirects to `/account/profile` |

```ts
export const OWN_PROFILE_PATH = '/account/profile'
export const profilePath = ({ playerId, ownId }) =>
  playerId === ownId ? OWN_PROFILE_PATH : `/community/${playerId}`
```

Every link to a player's profile goes through `profilePath`.

## C-7 Analytics

`/account/profile` is already ID-free, so `pageView` (usage-analytics UA1)
sends it as `/m/account/profile`. The `/community/me` rewrite stays for the
redirect.

## C-8 War Cry removal (PF1)

- Drop `players.tagline`, `players.tagline_label`, `players.notes` (the
  lobby prompt answers), `players.birthday` (PF-D12) and
  `players.playtomic_username` (never asked for, empty for everyone).
- Every function whose latest definition names them is recreated without
  them: `update_my_profile`, `admin_update_player`, `admin_add_player`,
  `private.create_partner_player`, `private.create_player_for_confirmed_user`,
  `private.delete_account`. Find them by grepping the latest migration that
  defines each function. Payload and metadata keys they no longer read are
  ignored. Grants stay as they were (`db:grants:check`).
- Account deletion follow-ups stop scanning `players.notes`
  (`private.record_deletion_followups`, `admin_list_deletion_followups`);
  existing follow-up rows on `players.notes` are deleted. `tournaments.notes`
  stays.
- `players_public` is recreated without `tagline`, `tagline_label`,
  `birthday_md`, `birthday_month`, `birthday_day`, then given the same names
  back as null stand-ins (`null::text`, `null::integer`) for tabs opened
  before the merge. `admin_get_player_pii` keeps its shape and returns
  `birthday` and `notes` as null. PF7's migration drops the stand-ins.
