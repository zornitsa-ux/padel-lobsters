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
- One task = one branch off `main`. Each step ends with a simplification and
  gap scan.

---

## Tasks

| #   | Task                   | What ships                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF0 | Plan                   | These docs. No code.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| PF1 | The cut                | Client only. Lobster Review out: `reviewScenarios.ts`, `ReviewBreakdownModal.tsx`, the admin breakdown in `AdminTools`, the review block on the player page. War Cry out everywhere it shows or is asked for: player page, Account card, Account edit form, signup form, admin player form; the client stops reading and writing `tagline` and `tagline_label`. Rivalries (Nemesis, Best partner, Jinx partner) and Head to head out of the player page. Birthday off the player page. Docs that name the Lobster Review updated. |
| PF2 | War Cry columns        | Migration: drop `players.tagline` and `tagline_label`, and their parameters and uses in the profile RPCs, `players_public` and the signup trigger. Ships at least a week after PF1 is released, so no open tab still sends them (PF-D3). Grants and types regenerated.                                                                                                                                                                                                                                                            |
| PF3 | The record             | `src/features/profile/playerRecord.ts`: `buildPlayerRecord` (C-1), `seasonSummary`, `publicRecord` (C-2), `sharedWith` (C-3), `partnerRecords` (C-4), and `useLeagueRecord` reading the member's league teams and matches. Pure functions with unit tests across every preset, the league, a sub, a no-show, a deleted partner, a Mexicano tie. No UI.                                                                                                                                                                            |
| PF4 | Your profile           | Route `/account/profile` (C-6). Sections in DESIGN §2: header, next up, last event, this season, your events with format chips, league, partners, opponents, your matches; the first-event layout. Account → View profile goes there. Links to your own player id anywhere in the app go there (`profilePath`, C-6). Analytics path updated (C-7).                                                                                                                                                                                |
| PF5 | Someone else's profile | `PlayerDetailPage` rebuilt per DESIGN §3: header with events count, "You and them" (C-3), last 3 months (C-2), recent events, the WhatsApp button as today. Admin section below, unchanged. `/community/<own id>` redirects to `/account/profile`.                                                                                                                                                                                                                                                                                |
| PF6 | Community              | Members tab: "In your next event" (players in your next event, with played together), then everyone with side and events count. Side and level filter chips. DESIGN §4.                                                                                                                                                                                                                                                                                                                                                           |
| PF7 | First-event marker     | Migration: `public.first_event_players()` (C-5) and its test. The marker on Community, "In your next event", the event's player list, the player's profile, and the admin's draw; the welcome line on the newcomer's own profile. `anon_read_lockdown.sql` extended. DESIGN §5.                                                                                                                                                                                                                                                   |

**Order:** PF1 → PF3 → PF4 → PF5 → PF6 → PF7. PF2 runs whenever it's a week
past PF1's release. PF4 to PF6 each need PF3. PF7 can go before PF6 if the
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
- **Signup form:** the lobby prompt goes. The signup metadata stops sending
  `tagline_label`; the trigger still accepts it until PF2, so an old tab
  signing up doesn't fail.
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
  Mexicano tie of 12–12 is a draw, not a loss.
- **The league:** a season counts once the member has a team in a published
  league. Its record is `getTeamRecord` over that team's matches, its place
  the group standing (`computeGroupStandings`), and the partner is the other
  player. League matches aren't events and don't add to the event totals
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
- **Empty states are the main case** (DESIGN §2.3): a member with one event
  sees the first-event layout, not zero tiles.

## PF7 notes

- The rule is EV7's played night (`private.has_played_night`), so levelling
  and the marker agree on who is new (PF-D8).
- **Test** `supabase/tests/first_event_players.sql`: a first-timer registered
  for an upcoming event is listed; once that event is finished they aren't; a
  member with a seed rating isn't; a guest isn't; a no-show at a finished
  event is no longer new (accepted, PF-D8); `anon` can't call it.
- **Grants:** execute to `authenticated` only; `db:grants` regenerated.

## Done when

A member opens their profile after an event and sees where they placed, who
they played with and what's next, in any format and the league. Another
member's profile shows what you share and a fair recent record, with no
partner or opponent lists. A first-timer is marked where people meet before
their first event, and the mark is gone once that event is over.
