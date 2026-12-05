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
  won: number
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
  `RecordTotals`. The league is read separately (`useLeagueRecord`), returning
  `LeagueEntry[]` for published leagues the player has a team in.

## C-2 What other members see

```ts
export function publicRecord({ record, now }): {
  events: number
  matches: { won: number; lost: number; total: number } | null // null under 10 matches
  bestFinish: { place: number; of: number } | null // null under 10 matches
  recent: EventEntry[] // latest 3, all time
}
```

- The window is the last 3 months before `now`, by event date.
- Under 10 matches in the window, `matches` and `bestFinish` are null and the
  card shows events only. No win % anywhere in this shape.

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
export function partnerRecords({ playerId, matches, players }): {
  partners: { playerId: string; matches: number; won: number; lost: number }[]
  opponents: { playerId: string; matches: number; won: number; lost: number }[]
}
```

- Scored matches in finished events, all formats that record matches.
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
  member (`status = 'active'`) where `not private.has_played_night`.
- One row per player per upcoming event. The client reads it once
  (`useFirstEventPlayers`, 5 min stale time) and asks `isFirstTimer(id)`.
  Their first event's date is the earliest row's event date.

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

## C-8 War Cry removal (PF2)

- Drop `players.tagline` and `players.tagline_label`.
- Every function whose latest definition still names them is recreated
  without them: `players_public`, the self-service and admin profile RPCs,
  the signup trigger's metadata read and account deletion. Find them by
  grepping the latest migration that defines each function. Grants stay as
  they were (`db:grants:check`).
