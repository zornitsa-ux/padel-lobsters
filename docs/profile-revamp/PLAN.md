# Profile revamp: plan

Status is tracked outside the repo; this plan holds the work breakdown and how
to do it. Design in [`DESIGN.md`](./DESIGN.md), interfaces in
[`CONTRACTS.md`](./CONTRACTS.md), choices in [`DECISIONS.md`](./DECISIONS.md).

**Goal.** Two views of a member. **Your profile:** your record across every
event format and the league, your next and last event, and your partner and
opponent records, which only you see. **Someone else's profile:** who they
are and what you share. Community helps you find the people you'll play with,
and a first-timer is marked before their first event.

**Constraints**

- **Nothing new is stored per member.** The record is derived from rows
  members can already read (events, registrations, matches, King of the Court
  results, league teams and matches). One new read-only RPC (C-5) returns the
  first-timers in upcoming events. So account deletion has nothing new to
  wipe (PF-D7).
- **Nothing new on signed-out pages.** Profiles and Community stay behind
  sign-in (`authPaths.ts`); the RPC is granted to `authenticated` only.
- **Partner and opponent records show on your own profile only** (PF-D5).
- **No cross-format points.** Totals add only what every counted event has
  (events, and match W–L where matches are recorded). Games add up only where
  the preset says match points add up (`addsMatchPointsToStats`).
- **Copy** is written into the code, not into these docs.
- **No player names, emails or IDs** in tests, fixtures or PRs. Use invented
  players.
- **Client and database ship apart.** Vercel deploys the client on merge;
  Jon runs the migration later with `npm run release`. So each PR's client
  works against the database before and after its migration, and a tab
  opened before the merge keeps working after the migration (PF-D3).
- One task = one branch off `main`. Each step ends with a simplification and
  gap scan.

---

## Tasks

| #   | Task                   | What ships                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF0 | Plan                   | These docs. No code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| PF1 | The cut                | Lobster Review out: `reviewScenarios.ts`, `ReviewBreakdownModal.tsx`, the admin breakdown in `AdminTools`, the review block on the player page. War Cry out everywhere it shows or is asked for: player page, Account card, Account edit form, signup form, admin player form, and the lobby prompt answers kept in `players.notes`. Rivalries (Nemesis, Best partner, Jinx partner) and Head to head out of the player page. Birthday out of public view: off the player page, and out of `players_public` and the roster select; it stays in signup, the Account editor and the admin form (PF-D12). The admins' Upcoming birthdays card on Home goes. Migration: drop `players.tagline`, `tagline_label`, `notes` and the unused `playtomic_username` (C-8). Docs that name the Lobster Review updated. |
| PF2 | (folded into PF1)      | The War Cry columns go in the cut's migration (PF-D3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| PF3 | The record             | `src/features/profile/playerRecord.ts`: `buildPlayerRecord` (C-1), `seasonSummary`, `publicRecord` (C-2), `sharedWith` (C-3), `partnerRecords` (C-4, on `buildPlayerStats`), and the league record (`fetchLeagueTeamsForPlayer`, `playerLeagueRecord`, C-1). Pure functions with unit tests across every preset, the league with its knockout stages, a sub, a no-show, a deleted partner, a Mexicano tie. No UI.                                                                                                                                                                                                                                                                                                                                                                                          |
| PF4 | Your profile           | Route `/account/profile` (C-6). Sections in DESIGN §2: header, next up, last event, this season, your events with format chips, league, partners, opponents, your matches; the first-event layout. Account → View profile goes there, and Account's stats card (`AccountStatsSection`, `YourStatsCard`: win %, Nemesis, Best partner) goes, since your profile replaces it. Links to your own player id anywhere in the app go there (`profilePath`, C-6). Analytics path updated (C-7).                                                                                                                                                                                                                                                                                                                   |
| PF5 | Someone else's profile | `PlayerDetailPage` rebuilt per DESIGN §3: header with events count, "You and them" (C-3), last 3 months (C-2), recent events. No message button (PF-D9). Admin section below, unchanged. `/community/<own id>` redirects to `/account/profile`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| PF6 | Community              | Members tab: "In your next event" (players in your next event, with played together), then everyone with side and events count. Side and level filter chips. DESIGN §4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| PF7 | First-event marker     | Migration: `public.first_event_players()` (C-5) and its test, and the end of the cut's stand-in columns (C-8). The marker on Community, "In your next event", the event's player list, the player's profile, and the admin's draw; the welcome line on the newcomer's own profile. `anon_read_lockdown.sql` extended. DESIGN §5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Order:** PF1 → PF3 → PF4 → PF5 → PF6 → PF7. PF4 to PF6 each need PF3. PF7 can go before PF6 if the
Community list is late: the marker then shows on the profile, the event's
player list and the draw first.

**Measuring.** Usage analytics (`docs/usage-analytics`) counts views of
`/m/account/profile` and `/m/community/:id`. It ships before PF4, so own
profile opens have a baseline (they count as `/m/community/me` until PF4).

## PF1 notes

- **What stays on the player page** until PF5: header (photo, name, level),
  the record tag (played · W–L · win %), side, lefty, Playtomic level, the
  admin's learned level, last 5, match metrics, tournaments, the admin block.
  Win % on someone else's page goes in PF5 (PF-D4), not in the cut.
- **Head to head** is an opponent record, so it leaves the public page with
  the rivalries (PF-D5). It comes back on your own profile in PF4.
- **Signup and the admin form:** the lobby prompt and its answer box go. The
  signup metadata stops sending `notes` and `tagline_label`, and the admin
  form stops sending `notes`. The functions that take them read only the keys
  they know, so an old tab still sending them doesn't fail.
- **Birthday** (PF-D12): only the public day and month go. The full date
  stays in `players`, read through the existing PII paths (yourself, admins). The
  Home card (`AdminAlerts` birthdays, `upcomingBirthdays`) goes too.
- **The migration** (C-8) drops the four columns and recreates every
  function that names them. `players_public` loses `tagline`,
  `tagline_label`, `birthday_md`, `birthday_month` and `birthday_day`, but
  keeps each as a null stand-in column: a tab opened before the merge still
  selects them by name, and an unknown column fails the whole roster read.
  PF7's migration removes the stand-ins.
- **Release order:** the new client works against the old database (it only
  stops reading and sending), so Vercel's deploy on merge is safe before
  `npm run release`. Types and `db:grants` regenerated in the PR.
- **`useTeamResultsByEvent`** stays: Home and Past events read it.
- **Docs:** `event-system/PLAN.md` and `CONTRACTS.md` mention the Lobster
  Review; drop those lines. Old task logs in `team-events` stay as history.
- **Tests:** remove `reviewScenarios.test.ts`; update `PlayerProfile.test.tsx`,
  `PlayerDetailPage.test.tsx`, `settingsAvatar.test.tsx`,
  `SignupRequest.test.tsx` and the patch tests for the fields that went.

## PF3 notes

- **Took part** is C-15's rule (`eventParticipantIds`): registered and not a
  no-show, or in the event's matches; guests never. Only finished events
  (`isEventFinished`) count.
- **Places** come from where each screen already gets them: `eventStandings`
  plus `placingIn` for Americano and Mexicano, the saved team placing for King
  of the Court (`useTeamResultsByEvent`). A place shows only once the event's
  standings are visible to members (`revealsStandings` → `resultsSharedAt`;
  live and on-save presets at once), the same rule as Results.
- **W–L** comes from the event's scored matches (`isMatchScored`), so a
  Mexicano tie of 12–12 is a draw, not a loss. `buildPlayerStats` switches
  from `completed` to `isMatchScored` too, so the per-event W–L and the
  partner and opponent records (C-4) count the same matches.
- **The league:** a season counts once the member has a team in a league
  past `draft`. There's no by-player league read today, so
  `fetchLeagueTeamsForPlayer` reads `league_teams` where the member is
  `player1_id` or `player2_id`, then those leagues' matches. The W–L counts
  every played stage (group, semis, finals); `getTeamRecord` counts the group
  stage only, so the league record doesn't use it. The place is the group
  standing (`computeGroupStandings`) plus the furthest knockout stage
  reached. League matches aren't events and don't add to the event totals
  (PF-D6).
- **A new preset** shows up with no profile work, as long as it declares its
  parts: `recordsMatches`, `ranksEntries`, `savesPlacings`, `ranksByAverage`,
  `addsMatchPointsToStats`.

## PF4–PF6 notes

- Reuse `src/components/ui` first (`ListCard`, `LinkRow`, `Chip`, `Avatar`,
  `StatGrid`, `Section`). New variants go into the ui component
  with a gallery entry.
- **Loading.** Matches and registrations are already cached app-wide
  (`useAllMatches`, `useAllRegistrations`). League teams and matches are
  fetched for the profile only. Derived records are memoised per player.
- **Account's stats card goes in PF4**, with Nemesis and Best partner, as
  your profile shows the same records. `buildPlayerStats` then has one
  caller, `partnerRecords`.
- **Empty states are the main case** (DESIGN §2.3): a member with one event
  sees the first-event layout, not zero tiles.

## PF7 notes

- **The rule** is "took part in a finished event, or has a seed rating"
  (PF-D8), not `private.has_played_night`, which counts rated events only.
- **Before the release** the client is live and the function isn't:
  `useFirstEventPlayers` treats a missing function (PostgREST `PGRST202`) as
  no first-timers, with no error shown. Other errors still surface.
- **Test** `supabase/tests/first_event_players.sql`: a first-timer registered
  for an upcoming event is listed; once that event is finished they aren't,
  in every format (King of the Court, Mexicano, signup only) and before
  ratings are applied; a member with a seed rating isn't; a guest isn't; a
  no-show at their first event still is; `anon` can't call it.
- **Grants:** execute to `authenticated` only; `db:grants` regenerated.

## Done when

A member opens their profile after an event and sees where they placed, who
they played with and what's next, in any format and the league. Another
member's profile shows what you share and a fair recent record, with no
partner or opponent lists. A first-timer is marked where people meet before
their first event, and the mark is gone once that event is over.
