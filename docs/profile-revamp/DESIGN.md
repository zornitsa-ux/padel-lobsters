# Profile revamp: design

How the two profile views, Community and the first-event marker work. Tasks in
[`PLAN.md`](./PLAN.md), interfaces in [`CONTRACTS.md`](./CONTRACTS.md).
Wording lives in the code.

## 1. What a member's record is

The record starts from attendance, not matches, so every format counts.

- **An entry** is a finished event the member took part in (C-15: registered
  and not a no-show, or in the event's matches). Each entry carries what the
  event's preset records:

  | Preset parts                                           | Entry shows                        |
  | ------------------------------------------------------ | ---------------------------------- |
  | `recordsMatches`, `ranksEntries` (Americano, Mexicano) | place of N, W–L, games (Americano) |
  | `savesPlacings` (King of the Court)                    | the team's place of N              |
  | none of these (signup only)                            | played                             |
  | place not visible to members yet, or not saved         | played (plus W–L if recorded)      |

- **The league** adds one entry per season the member had a team in: partner,
  division and group, W–L over every played stage, group place and how far
  the team got in the knockout. It sits in its own card and under
  the League chip, and doesn't add to the event totals.
- **Totals** add only what every counted event has: events, formats, and
  match W–L over the events that record matches. Games add up only over
  presets where `addsMatchPointsToStats` holds (Americano today); one event's
  games show on that event's line.
- **"This season"** is the calendar year.

## 2. Your profile (`/account/profile`)

Reached from Account (View profile), from your own name in a result or a
list, and later from an email. Ordered by time, then numbers.

### 2.1 A regular, top to bottom

1. **Header:** photo, name, Playtomic level, side, lefty, member since; Edit
   opens the Account editor.
2. **Next up:** your next event you're registered for, with a link to it.
   Not registered: the next open event with Join. No upcoming event: hidden.
3. **Last event:** name and date, place of N, W–L, games where they count,
   then the faces of the people you played with (partners and opponents,
   each linking to their profile) and a link to the results.
4. **This season:** events, matches W–L, formats.
5. **Your events:** every entry, newest first, filterable by format chips
   (All plus one per format present, League included). Each row links to the
   event's results. Shows the latest few, then "all N".
6. **League:** the current or latest season (partner, group, W–L).
7. **Partners** (only you): who you partnered most, matches together and
   W–L, sorted by matches together. Shows the top few, then see all.
8. **Opponents** (only you): who you played against most, matches and W–L.
9. **Your matches:** matches, win %, games (formats with match points only,
   said under the tiles).

### 2.2 Who sees it

Only you. The route renders your own profile from the session; there's no
player id in it. An admin sees their own too, not someone else's this way.

### 2.3 Before and after your first event

- **No finished event yet:** the header, then the welcome line with the date
  of your first event (from your registration), then next up. No tiles.
- **One finished event:** "your first Lobsters event" with place and W–L,
  the people you played with (partner or opponent, matches), then the next
  event with Join. Season tiles and totals show from the second event.

## 3. Someone else's profile (`/community/:id`)

1. **Header:** photo, name, level, side, lefty, member since, events count.
   The first-event marker if they're new (§5).
2. **You and them** (only when there's something): events you both played,
   how often as partners and as opponents, the last one; the next event
   you're both in; the league season you partnered in. Computed for the
   viewer only (C-3).
3. **Last 3 months** (C-2): events, matches W–L with the match count, best
   finish. Under 10 matches in that window: events only. No win %.
4. **Recent events:** the latest three entries, place or played. No W–L and
   no faces on these rows.
5. **Admin section:** below, unchanged (learned level, contact details on
   demand, resend invite, edit, delete account).

No partner, opponent or head-to-head lists, and no message button: phone
numbers are admin-only (PF-D9). Your own id redirects to `/account/profile`.

## 4. Community (Members tab)

1. Search and filter chips: side (left, right) and "Near your level"
   (within 0.5 of your Playtomic level either way; not offered when you have
   no level, and a member with none never matches). No fixed level bands
   (PF-D13).
2. **In your next event:** the players registered for your next event, each
   with level and how often you've played together, the marker on
   first-timers, and a count of first-timers, newest first by join date.
   Hidden when you aren't registered for anything upcoming.
3. **Everyone:** all members, each with side and events count, newest first
   by join date, you pinned to the top. The "new this month" filter isn't added:
   the marker replaces it.

## 5. The first-event marker

- **Who:** a member registered for an upcoming event who hasn't taken part
  in a finished event and has no seed rating (PF-D8), from
  `first_event_players()` (C-5).
- **Where:** Community (both lists), the event's player list, their profile
  header, the admin's draw (matchmaking pool), and on their own profile as
  the welcome line.
- **When:** from registering until that event is finished, whatever its
  format and whether or not ratings were applied. A no-show keeps the marker
  for their next event.
- It never says anything about level.

## 6. Who can read what

| Data                               | Who               | How                                                      |
| ---------------------------------- | ----------------- | -------------------------------------------------------- |
| Your full record, win %            | you               | `/account/profile`                                       |
| Partner, opponent, head to head    | you               | own profile only; never rendered for another member      |
| Someone's last 3 months (option B) | signed-in members | `/community/:id`                                         |
| You and them                       | the viewer        | computed from the viewer's own matches and registrations |
| First-timers in upcoming events    | signed-in members | `first_event_players()`, `authenticated` only            |
| Anything above                     | signed out        | nothing: both routes are behind sign-in                  |

The underlying rows (matches, registrations, results) are already readable by
every signed-in member, as on Results. "Only you" is a rule of what the app
shows, not a new restriction on those rows (PF-D5).

## 7. Account deletion

Nothing new is stored. A deleted member keeps their anonymised name in past
results, and every list here skips non-selectable players
(`isSelectablePlayer`): partners, opponents, played with, You and them, In
your next event, Community. The marker RPC joins active players only.
