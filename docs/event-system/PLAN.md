# Event system: plan

Status is tracked outside the repo; this plan holds the work breakdown and how
to do it. Design in [`DESIGN.md`](./DESIGN.md), interfaces in
[`CONTRACTS.md`](./CONTRACTS.md), choices in [`DECISIONS.md`](./DECISIONS.md).

**Goal.** Every event moves from signup to wrapped up the same way. This
plan lays the foundation: one "finished" rule from the clock, today's two
formats as presets, and the to-dos left after an event.

**Constraints**

- **Migrations:** review → merge → `npm run release` from `main`
  (CLAUDE.md). No MCP or dashboard writes to production.
- **Testing is local only** (local stack, `npm run db:test`, plus
  `npm run rehearsal:sync` for EV1).
- **Behaviour stays as today** except where DESIGN §3 and §6 say otherwise.
- **Copy:** only "Finish tournament" becomes "Apply ratings" (and its detail
  line). Any other new wording goes to the owner in review.
- **No player names, emails or ids** in tests, fixtures or PRs.
- One task = one branch off `main`.

---

## Tasks

| #   | Task                            | What ships                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EV0 | Plan                            | These docs. No code.                                                                                                                                                                                                                                                                                             |
| EV1 | Finished in the database        | Migration: C-1 helpers; every reader in DESIGN §3 "Database" moved onto them; `tournament_start_ts` 19:00 default (EV-D4). Shared cases file (C-4) and `supabase/tests/event_clock.sh`. DB test for the readers (below). Grants and types regenerated. No client change.                                         |
| EV2 | Presets                         | `presets.ts` (C-3). `eventFormat.ts` reads it. Lifecycle code (`eventPhase`, `runOfShowSteps`, `useEventLifecycle`, `resultsPhase`, `hasLiveScores`, the Scores tabs) asks preset parts, not `isKingOfTheCourt`. No behaviour change: existing tests pass unchanged.                                             |
| EV3 | Finished in the client          | `eventEndMs`, `isEventFinished` (C-2), renamed at every caller. `eventPhase`, `eventTimeGroup`, `resultsPhase`, `resultsWithheld` per DESIGN §3 "Client" and §6 (C-6). Run-of-show "Finish tournament" → "Apply ratings". Vitest suite over the shared cases.                                                    |
| EV4 | To-dos and wrapped up           | `eventTodos.ts` (C-5); `runOfShowSteps` reads it for the steps they share. No new screen.                                                                                                                                                                                                                        |
| EV5 | Past cards link to the event    | A past event's results card links to `/events/:id` (Info tab), as upcoming and awaiting cards do.                                                                                                                                                                                                                |
| EV6 | Record when a spot is cancelled | Migration: `registrations.cancelled_at timestamptz`, stamped by a trigger (`registrations_stamp_cancelled`) whenever a row becomes `cancelled`, so no cancel path can forget it. Once set it doesn't move; a check allows it only on cancelled rows. No backfill. DB test through every path that cancels today. |
| EV7 | Played a rated event            | Migration: `private.has_played_night` counts only `tournament` and `seed` rating events; a spot in a finished event no longer counts (EV-D8). Name and callers unchanged. Ratings only. DB tests updated: King of the Court and an unrated Americano are not a rated event.                                      |
| EV8 | Not wrapped up, on Admin        | `eventsToWrapUp` (C-5). Admin's "Needs attention" lists each finished event not wrapped up, newest first, above the unpaid and merch rows: date and format, then the first open required to-do as its run-of-show step. Links to `/events/:id/manage`. No migration.                                             |

**Order:** EV0 first (EV1 and EV6 cite it). EV1 and EV2 in parallel → EV3
(after EV2, and after EV1's release) → EV4 → EV8. EV5 and EV6 any time. EV7
after EV1's release.

- **EV1 ships on its own:** merge, then `npm run release` (it checks
  grants too). It changes only database behaviour (played
  nights, deletion, signups refused once finished). Not sign-in-facing.
- **EV3 after EV1's release**, so the app and the database agree on when an
  event is finished. Its standings rule (EV-D5) and the finished rule ship in
  the same PR: either alone would show unrevealed rankings or keep finished
  Americanos under Upcoming.
- **EV4 after EV3:** to-dos need "finished".
- **EV8 after EV4:** it lists what `isWrappedUp` leaves out.

## How to do each task

### EV1

- One migration. Function style as in `20261124150000_account_deletion.sql`:
  `set search_path`, `security definer` where the reader already is, grants
  restated after `create or replace`.
- Recreate each reader from its **latest** definition (the migration file
  named in `grep -l "function <name>" supabase/migrations/*`, last one wins),
  changing only the status test. Diff each new body against the old one in
  the PR description's checklist.
- `register_for_tournament`, `register_team_for_tournament`: the finished
  check sits after the admin check, so an admin acting for someone keeps
  today's behaviour (EV-D3). New result code `event_finished`; the client
  shows its generic error (no copy needed: the UI already hides signup once
  over).
- `in_live_event` keeps "date ≤ today"; only "not completed" becomes "not
  finished".
- **DB test** (`event_finished_readers.sql`, invented players only), one
  transaction, rolled back:
  - A King of the Court dated yesterday, `status = 'upcoming'`: a registered
    player has a played night, isn't in a live event, can't register; an
    admin can still register someone.
  - The same event today, before its end: in a live event, can register
    (when there's room).
  - An Americano past its end, not `completed`: played night counts;
    `admin_transfer_registration` still works.
  - `completed` before the end: finished.
  - Reminders: a finished event is skipped.
- **Rehearsal:** `npm run rehearsal:sync`, apply, then count played nights
  and live-event blocks before and after. Expected: only players in a past King of the
  Court that was never completed change.

### EV2

- Start from `eventFormat.ts`. Keep `isKingOfTheCourt` for code outside the
  lifecycle (draws, forms, cards); DESIGN §4 lists what moves.
- Add a preset test: each preset's parts, and `presetFor` on an unknown
  format.

### EV3

- Rename `isEventOver` → `isEventFinished` everywhere, then change its body.
  Keep `DEFAULT_EVENT_DURATION_MINUTES` the one default.
- `eventPhase` (Americano): `finished` replaces `status === 'completed'` in
  the `social`/`revealed` branch. `sealed` and `live` stay for before the
  end.
- `eventTimeGroup`: `awaitingResults` = finished and `resultsWithheld` for a
  player; `finished` = the rest of the finished events. Keep
  `AwaitingResultsCard`.
- `resultsWithheld` no longer reads `status` (C-6). Check every caller:
  Home banners, past results, Scores, My tournament, `nextMatch`.
- Update the tests that assert "Americano isn't over until Finish"; each
  change cites EV-D1 in the test name or a short comment.
- Run-of-show: step id `finish` → `apply_ratings`; title "Apply ratings";
  detail "Applies learned ratings and locks scores". Still locked until all
  matches are scored.

### EV4

- `eventTodos` per DESIGN §5. `isWrappedUp` exported for later screens; no
  caller yet besides tests.

### EV5

- Find the past results card in `pastEvents/`; wrap or link with the existing
  `LinkCard`. Check the public (signed-out) page too.

### EV6

- A BEFORE INSERT OR UPDATE trigger on `registrations`, not an edit to each
  path. The paths that write `cancelled` today, all covered by the DB test:
  `cancel_registration_row`, `cancel_team_rows`, `apply_registration_transfer`,
  `apply_team_transfer`, `respond_to_transfer` (a decline drops the
  recipient's waitlist spot), `change_team_partner`, and `delete_account`
  through the cancel helpers.

### EV7

- One migration recreating `private.has_played_night` from its EV1 body
  without the spot branch. Keep the name: `levelling_start_stands` and
  `complete_levelling` call it, and neither changes.
- DB tests: in `event_finished_readers.sql`, a past King of the Court and an
  Americano before ratings are applied are not a rated event; a `tournament`
  rating event makes one. In `levelling.sql` (8b), a player with no level
  whose only night was a King of the Court gets the walls start; a seeded
  player keeps their learned rating.
- **Production check (read-only):** count players for whom `has_played_night`
  holds only through a spot, and of those, how many have no level or a
  levelling start (the only players either rule reaches). Expected: none.

### EV8

- `eventsToWrapUp({ tournaments, matches, now })` in `eventTodos.ts`, built
  on `eventTodos` and `isWrappedUp`; no second rule. AdminTools already loads
  `useTournaments` and `useAllMatches`, so no new query.
- One row per event, not a summary row. Title: `formatDayMonth` and the
  format as the event form names it (`formatOptionLabel` in `eventFormat.ts`,
  which `FORMAT_OPTIONS` shares). Subtitle: the first open required to-do,
  named by the run-of-show step that closes it (`todoStepTitle`, from
  `STEP_TITLES`).
- Follows from the rule, no special cases: King of the Court never shows (its
  only to-do is optional); an Americano with no schedule stays listed with
  "Enter scores" until the signup-only preset.

---

## Step 2: Signup only

A preset for events the app signs people up for but doesn't run: training,
outings, Friday sessions, nights in a format the app doesn't have yet.
Organizers used an Americano and ignored its schedule. Decisions in EV-D9.

| #    | Task                   | What ships                                                                                                                                                                                                                                                                  |
| ---- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EV9  | Signup-only preset     | Migration: `tournaments_format_check` allows `signup_only`; `tournaments_signup_only_is_individual` keeps it solo. `SIGNUP_ONLY_PRESET` and its parts (C-3). Form option "Signup only". No schedule, results, Oscars or format line for it (DESIGN §4). No to-dos. DB test. |
| EV10 | Convert one past event | A past Americano used for signup only becomes `signup_only`: a one-off data fix Jon runs, not a migration. Format only; a second fix deletes its matches (EV-D10). The You tab shows rounds only for a preset that records matches.                                         |

**Order:** EV9, then its release (`npm run release`), then EV10. Until the
release, saving a signup-only event fails at the format check (admins only).

### EV9

- **Preset (C-3).** `play`, `scoring` and `standingsShown` gain `none`;
  `oscars` is a new part. `recordsMatches` becomes
  `play === 'rounds_drawn_up_front'`, so `none` isn't read as recorded play.
  New parts: `hasSchedule` (play isn't `none`), `ranksEntries` (scoring isn't
  `none`), `runsOscars`.
- **Database.** Registration RPCs key on `entry_mode`, and no function reads
  `format` (checked against the live definitions), so signup, waitlist,
  payments, transfers and cancels are unchanged. `has_played_night` counts
  rating events only (EV7): nothing to change. DB test
  `supabase/tests/signup_only.sql`: one registers, the next waits, team entry
  and an unknown format are refused.
- **Phase.** Every preset without recorded matches runs on the clock: `open`,
  `live` on the event day, `social` once over; `revealed` only when placings
  are saved. The run of show shows from `live`, with the raffle steps only.
- **Callers ask parts:**
  - Tabs: `visibleEventTabs` takes `format`; Schedule needs `hasSchedule`,
    Oscars `runsOscars`. `/schedule` and `/oscars` redirect to Info without
    them.
  - Results (`Scores`): Final Ranking needs `ranksEntries`; with no tab to
    show, it redirects to Info.
  - Schedule buttons (event card, Home next event): `hasSchedule`.
  - Past cards: `ranksEntries`, else the "Event info" link only.
  - Home results banners: `ranksEntries`.
  - Manage: the Scored tile and scoring progress already ask `recordsMatches`.
- **No format line for players.** `formatLabel` returns `''` for
  `signup_only`; each caller drops its line, badge or pill (event card, Info,
  signed-out badge, share message, calendar, link preview, share image). The
  form names it "Signup only" (`formatOptionLabel`).
- **Form.** Max Players takes any number for Signup only (no courts of four:
  that only serves a drawn schedule), and the gender-balance caption under
  Player Mix shows only for a preset with a schedule.
- `isKingOfTheCourt` stays where it means King of the Court itself: the form's
  team fields, team capacity, starting courts, team results, Home's
  King-of-the-Court line.

### EV10

- **The data fix.** Not a migration (repo CLAUDE.md): the SQL is drafted in
  the scratchpad, rehearsed on a synced production copy, and handed to Jon,
  who runs it against production. It matches the event by its date, format
  `lobster_matching`, entry `individual`, status `completed`, results not
  shared, no rating events and no match with a score (the premise: nothing
  was played). It locks the row, raises unless exactly one row matches and
  exactly one is updated, sets `format = 'signup_only'` and prints what it
  converted. Everything else stays: matches, status, completed and shared
  times, registrations, raffle and Oscars rows. A second run raises.
- **Nothing in the database refuses it.** The only trigger on `tournaments`
  fires on an `entry_mode` change; the checks allow `signup_only` with
  `individual` entry; no function reads `format`.
- **Rehearsal** (`npm run rehearsal:sync`, then the SQL in a rolled-back
  transaction): exactly one row changes, only its format (whole-row compare);
  the rows of every event's matches, registrations, raffle winners, Oscars
  sessions and rating events, and the deletion follow-ups, unchanged by
  checksum; a second run, or one of its matches given a score, raises;
  `has_played_night`, `in_live_event` and `deletion_summary` unchanged for
  every player; `event_finished` and the end
  time unchanged for every event.
- **Client.** The event has no to-dos, so it leaves the EV8 Admin list; no
  Schedule, Results or Oscars tab (the routes redirect to Info); past card
  "Event info" only; no format line. Its kept matches stay out of the event:
  `MyTournament` shows rounds only when the preset records matches.

---

## Step 3a: The lock, and replacing a no-show

One rule decides who can change who plays: the registration list until the
lock (12 hours before the start), the schedule from then on (DESIGN,
Principles; EV-D12). On the night, a no-show is replaced by a member or a
guest, slot for slot (DESIGN §8, EV-D11). A smooth night and accurate
records, not a walk-in system. Interfaces in C-8 and C-9.

| #    | Task                     | What ships                                                                                                                                                                                                                                                                                                                                 |
| ---- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| EV11 | Replace, in the database | Migration: `private.event_locked` (C-9); player status `guest` (no account, never registered); `registrations.no_show_at`; `admin_replace_player` (C-8), from the lock only. Nobody twice in a round. Guests stay out of signup name checks. DB test `supabase/tests/replace_no_show.sql`. Grants and types regenerated. No client change. |
| EV12 | The lock                 | Migration: every edit to the registration list (signups, waitlist, transfers, cancels, promotions), by players and admins, closes at the lock; no schedule can be saved before it. Client: `isEventLocked`; the registration list and Matchmaking follow it; players see when registration closes. DB test through every path.             |
| EV13 | Ready for guests         | Guests left out of member lists, pickers, Community, profiles and emails, with no profile link. Apply ratings takes its players from the matches and skips any match with a guest. No new screen.                                                                                                                                          |
| EV14 | Replace, for admins      | From the lock, on the registration list: a player, then "Replace", then a member or a guest's first name. Confirmed with `useConfirmOnBehalf`, naming both players. A "No-show" mark on the registration.                                                                                                                                  |

**Order:** EV11, then its release (`npm run release`). EV12 and EV13 after
EV11 merges, in either order, each released before EV14: EV14 is the only way
a guest comes to exist, and Replace needs the list locked. Admins hear how the
lock works (DESIGN, Principles) before EV12 ships, since it closes their
cancels and transfers 12 hours earlier than today.

### EV11

- **Guest.** A `players` row with `status = 'guest'`: the name as typed
  (tidied: trimmed, inner spaces collapsed), no email, no auth user
  (`ensure_auth_user_for_player` skips it). Not `placeholder`: signup refuses
  any name that matches a placeholder, so a guest "Alex" would block the next
  real Alex. Player status has no check constraint, so nothing else to allow.
- **A guest is never registered.** Trigger `registrations_refuse_guest`
  raises `player_is_guest` on any live spot for a guest, whatever the path.
  Capacity, waitlist, payments, reminders, the raffle and Oscars votes all
  read registrations, so a guest stays out of them.
- **A guest stays a guest** (`players_guest_status_fixed`) until linking to
  an account exists: made active, they would have no auth user.
- **Nobody twice in a round** (`matches_one_place_per_round`): subs hold no
  registration, so a transfer to a sub could otherwise put them in two
  matches of one round.
- **Signup names.** `signup_name_match` ignores guests; the signup hook only
  checks placeholders and reserved names, so it needs no change.
- **Anon.** Signed-out visitors read no player table or view
  (`anon_read_lockdown.sql`); the public counts read registrations only.
  `has_played_night` reads rating events, which a guest never gets (EV13).
- **Deletion.** The deletion summary and follow-ups read registrations,
  league teams and free text: a guest has none. An admin can still delete a
  guest through `admin_delete_account` (it has no auth user to remove).
- **DB test:** every refusal in C-8; leaving halfway (scored matches
  untouched, no mark) against a no-show (every match replaced, marked);
  registrations, payments and the public count unchanged; a guest has no
  account, can't be registered or put in as a member, and is invisible to
  anon.

### EV12

- **One name for the lock.** Every reader of the 12-hour line moves from
  `tournament_transfers_closed` to `private.event_locked` (C-9): `create_transfer`,
  `respond_to_transfer`, `admin_force_accept_transfer`, `change_team_partner`,
  `cancel_my_team`. Same line, so no behaviour changes for these.
- **Close the list at the lock, for admins too** (EV-D12 supersedes EV-D3 here):
  - `register_for_tournament`, `register_team_for_tournament`: refused from
    the lock with a new code `registration_closed`, for players and admins
    (today: players once finished, admins until ratings are applied).
  - `cancel_registration`, `promote_waitlist_registration`,
    `admin_cancel_team`, `admin_promote_team`, `admin_transfer_registration`:
    refused from the lock (today: open until ratings are applied).
  - King of the Court has no schedule, so an admin partner change
    (`change_team_partner`, admin side) stays open after the lock: it is
    that preset's replace until it gets one (EV-D12). A preset that records
    matches (a team Americano) closes it at the lock: Replace covers it.
  - From the lock a player changes nothing (Jon, 1 Dec: EV-D12): declining
    a transfer, withdrawing their own offer and answering a team invite are
    refused too, and the Info tab hides those actions (#236).
  - From the lock an admin's King of the Court partner change counts as
    accepted, and account deletion waits until the event is over (Jon, 1 Dec).
  - The full list of codes is in C-9.
  - Payments (`set_registration_payment`) are untouched (Principle 6).
- **No schedule before the lock.** A trigger on `matches` refuses an insert
  before the lock, so a schedule is always drawn from the final list. Check
  the seed and e2e fixtures that insert matches for future events.
- **Client:**
  - `isEventLocked({ tournament, now })` (C-9), tested against shared cases
    with the database.
  - Registration list: Add, Cancel, Transfer and Promote leave at the lock,
    for admins too (`isEventLocked`). The list stays on screen until it's put
    away (`isRosterHidden`: ratings applied, or finished for other presets),
    since Replace works from it. The waitlist closes with signups.
  - Matchmaking: the draw opens at the lock; before it, it says when.
  - Players see when registration closes (event card and Info), and a signup
    refused with `registration_closed` gets its own message. Wording to Jon.
- **Fixes #231 at the cause:** a cancel can only happen before the lock, and
  no schedule exists then, so no cancelled player is left in the matches.
- **DB test:** each path above just before and at the lock, as a player and
  as an admin; payments still change after it.

### EV13

- **Guests out of member lists.** As deleted accounts are (account-deletion
  AD3): `isSelectablePlayer` returns false for `guest`, so `useMembers` and
  every picker leave them out. Also out of Community, the player page
  (`PlayerDetailPage`), birthdays, member counts and anything that emails or
  messages a player. The roster (`players_public`) still returns them, so the
  schedule and results can name them. A guest's name never links to a
  profile.
- **Apply ratings from the matches** (Principle 5). Today `useEventLifecycle`
  builds the rated players from `registered` rows, and the rating update
  throws "player … not in ratings" for a match player outside that list
  (`rating/update.ts`). Instead:
  - the rated players are the ids in the event's scored matches that count
    (`ratedMatches`), named and levelled from the roster;
  - any match with a guest is skipped (Jon, 25 Nov: a walk-in's matches
    never count for ratings);
  - so a member sub is rated, and a no-show, who played no match, isn't.
  - Priors for a member sub come as for anyone else: learned rating, else
    level.
- **Standings.** The final ranking seeds from registrations and adds the ids
  in the matches (`computeTournamentStandings`): a member sub and a guest
  appear from their matches, named from the roster. A no-show (`no_show_at`)
  is left out of the seed (Jon, 1 Dec: EV-D13); anyone else registered who
  played no match appears last with no games, as today.
- Ships before any guest can exist (before EV14).

### EV14

- **Flow.** The admin's registration list (Info tab: Manage has none, and
  EV12 keeps the list on screen from the lock for this), from the lock: a
  registered player who is in an unscored match has "Replace". Pick a member
  (`useMembers`, active and levelled), or type a guest's first name. Confirm
  with `useConfirmOnBehalf`, naming the player out and the player in, before
  calling `admin_replace_player`. Before the lock, Replace isn't offered
  (`not_locked`).
- **After a replace,** invalidate the matches and `broadcastSchedule`, as
  the matchmaker's save does: Broadcast is the only live update, and an update to a
  match row isn't pushed to peers otherwise.
- **Marks.** A "No-show" mark on a registration with `no_show_at`. Each
  refusal code in C-8, and `schedule_changed` and `player_twice_in_round`,
  gets a message; the wording goes to Jon in review.
- **Team level.** A replace clears the sub's team level. `normalise` reads
  null as 0, and `{match.team1Level && …}` in `Schedule.tsx` would then
  render "0": show the average only for a level above 0, and leave the CSV
  cell empty.

### Later, only if needed

- **Admin reference in the app:** docs and images, for admins only, that
  explain the event system from DESIGN's Principles (the lock, the two
  records, Replace), for when a question comes up.
- **King of the Court:** it records no matches, so a sub there means a
  partner change (`change_team_partner`), not a replace.
- **Linking a guest to an account** once they sign up.
- **A level guess for guests,** for the Mexicano draw (step 3b).

---

## Step 3b: Mexicano

A solo format drawn round by round from the standings (DESIGN §9). Decisions
EV-D14 to EV-D21; interfaces C-10 to C-14.

| #    | Task                  | What ships                                                                                                                                                                                                                                                                                       |
| ---- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| EV15 | Mexicano preset       | Migration: `mexicano` allowed, solo only; `private.records_matches` in `admin_replace_player` and `change_team_partner` (C-10). Preset and parts, standings rule (C-14), scores up to 24 in total, live standings, phase and to-dos. Form option stays hidden. DB test. Needs `npm run release`. |
| EV16 | Round-by-round draw   | `drawRound` (C-11) with tests; the draw screen; `admin_save_mexicano_round` (C-13) writing the round and its run (C-12); broadcast. The You tab and next-match say when the next round isn't drawn yet. Turns the form option on. DB test. Needs `npm run release`.                              |
| EV17 | Mexicano player stats | `buildPlayerStats` counts Mexicano matches as played, won and lost, and leaves their points out (EV-D19). No migration.                                                                                                                                                                          |

**Order:** after step 3a (EV14 released): Mexicano relies on the lock and on
Replace. EV15, its release, then EV16 and its release. EV17 any time after
EV15. Copy goes to Jon in review.

### EV15

- **Migration.** `tournaments_format_check` adds `mexicano`;
  `tournaments_mexicano_is_individual` (as `tournaments_signup_only_is_individual`).
  `private.records_matches(format)` (C-10) replaces the `lobster_matching`
  tests in `admin_replace_player` and `change_team_partner`. Grants, types.
  DB test `supabase/tests/mexicano.sql`: a solo Mexicano saves, a team one is
  refused; Replace works on it. `supabase/tests/signup_only.sql` uses
  `mexicano` as its unknown format today: change it to another word.
- **Preset (C-10).** `presets.test.ts` lists `mexicano` among the formats
  that fall back to Americano: move it to its own preset. `playsOnCourt`
  covers it (test). `formatLabels.ts`
  already names it "Mexicano". `recordsMatches` covers both drawn plays, so
  `hasLiveScores`, Scores' Matches tab, `MyTournament`'s rounds, Manage's
  Scored tile and `EventFormModal`'s Max Players rule follow.
- **Scores to 24.** `ScoreEntry` caps each side at `MAX_SCORE = 15`. For
  `maxMatchTotal` 24: each side up to 24 and the two together up to 24; a
  higher total is refused in the field, as today's cap is. Two things lean
  on the cap of 15 and follow the preset: `isUnambiguousEntry` moves focus
  after a single digit from 2 to 9 (with 24, a "2" may be "22"), and the
  select variant's options run 0 to `MAX_SCORE`. Tests for 22–2.
- **Standings (C-14).** `computeMexicanoStandings` with unit tests (sit-outs,
  a draw, a leaver, the head-to-head tie). `Scores.tsx` and
  `ScoresRankingTab.tsx` pick it by preset; columns show the average.
- **Live standings.** `resultsWithheld` (`resultsPhase.ts`) already allows
  them, since `'live'` isn't `'on_reveal'`. But players only get a Results
  tab once `anyResultsRevealed` (`eventPhase.ts`, via `visibleEventTabs`),
  which needs `revealed`: open it from the first scored match for
  `showsStandingsLive` (C-10). Test it.
- **Phase** (`eventPhase.ts`, DESIGN §9): a preset that draws each round is
  never `sealed` or `social`; once finished it is `revealed` by the clock
  alone, unless the overrun rule keeps it `live`. Tests beside the Americano
  ones.
- **Run of show** (`isRunOfShowVisible`, `eventPhase.ts`): its floor is
  `sealed` for presets that record matches, which a Mexicano never reaches;
  use `live` for a preset that draws each round, so the Oscars and raffle
  can run on the night.
- **To-dos** (`eventTodos.ts`): enter missing scores only; `ratingsOn` and
  `revealsStandings` already leave the other two out.
- **Form.** No option yet. Gender mode (Player Mix) isn't asked for a
  Mexicano (`EventFormModal`), for EV16 to use.

### EV16

- **Remove the dead path first.** `ScheduleGeneratorControls` still has a
  `format === 'mexicano'` rounds picker from the deleted V1 generators
  (matchmaking-v2 D-001); it goes, so a Mexicano never reaches the legacy
  controls.
- **`drawRound` (C-11)** in `src/features/events/mexicano/`, pure, with
  tests: courts used, sit-outs (fewest first, never twice running when
  avoidable, recorded seed), round 1 by level, later rounds by standings,
  1+4 against 2+3, strongest on the first court, deterministic per seed.
  Levels come from `toPlayerInput` (`generateSchedule.service.ts`) over
  `useMmRatings`, as `Schedule.tsx` builds `v2Roster`.
- **The draw screen** (Schedule tab, admin, from the lock: `Schedule.tsx`
  shows the draw in place of `MatchmakingContainer` for this preset). Who's
  in (DESIGN §9), ticks, "Draw round N", the preview, the existing swap mode
  on the preview, Save. Before the lock it says when the draw opens (EV12).
  Disabled with a reason while round N-1 has an unscored match.
- **Save (C-13).** `admin_save_mexicano_round` writes the round and its run
  together; then `broadcastSchedule` and invalidate the matches, as
  `useCommitSchedule` does after `saveMatches`. DB test
  `supabase/tests/mexicano_rounds.sql`: each refusal, append-only (earlier
  rounds untouched), nobody twice in a round, the run row.
- **Players.** `nextMatch.ts` (`currentRound`, `isSittingOutCurrentRound`)
  and the You tab: between rounds, "the next round isn't drawn yet"; sitting
  out this round. Wording to Jon.
- **Turn the form option on** (`FORMAT_OPTIONS`), with Max Players as for an
  Americano and no Player Mix.
- e2e: a Mexicano past the lock, draw round 1, score it, draw round 2.
- **With it, #242:** `admin_save_schedule` (C-9) replaces `saveMatches`'
  delete then insert, so a failed save after the lock can't leave an event
  with no schedule. The Americano matchmaker's save shows its refusals
  (`not_locked`, `player_twice_in_round`) in words. DB test
  `supabase/tests/save_schedule.sql`.

### EV17

- `src/lib/playerStats.ts`: `buildPlayerStats` takes the tournaments it
  already reads and, for a Mexicano match, counts it in played, won, lost,
  form and streaks, but adds nothing to points for and against or the
  average. Tests for a player with both kinds of match.
- Head to head and partner records count it as a result only. The Lobster
  Review (`community/reviewScenarios.ts`) reads standings and points: check
  what it should read for a Mexicano and ask Jon before changing it. All of
  this is the stopgap in EV-D19.
