# Event system: design

How an event moves from signup to wrapped up, for every format. This plan
covers the foundation: one shared "finished" rule, and today's two formats
(Americano, `lobster_matching`; King of the Court, `king_of_court`) set up as
presets. New formats and settings come in later plans that build on it.

Interfaces in [`CONTRACTS.md`](./CONTRACTS.md), choices in
[`DECISIONS.md`](./DECISIONS.md), tasks in [`PLAN.md`](./PLAN.md).

## Principles

These hold for every event and every preset. A new feature or action starts
by saying where it sits in them; if it doesn't fit, the principles change
first (with Jon), not the feature. They are also how the event system is
explained to admins.

1. **Two records, one in charge at a time.** The registration list says who
   signed up and who owes. The schedule says who plays where. Only one of
   them can change who plays at any moment.
2. **The lock switches them.** Twelve hours before the start the
   registration list locks and the schedule takes over. Players see it as the
   time registration closes. One line for players and admins alike.
3. **Before the lock, the list.** Signups, the waitlist, transfers and
   cancels change who is coming. No schedule exists yet.
4. **From the lock, the schedule.** The list is frozen: who signed up and who
   owes. The schedule is drawn from it, and from then on who plays changes
   only by Replace. A dropout after the lock is a no-show: they keep their
   spot and still owe, and a member or a guest takes their place in each
   unscored match.
5. **The schedule is the record of who played.** Ratings and standings read
   the matches. A match with a guest never counts for ratings.
6. **Payments stand apart.** A payment can be marked at any time; nothing in
   the lifecycle moves it.
7. **One rule for everyone on a court.** Whoever plays a rated match has a
   level, however they got there. Each action sits on one side of the lock
   and has one way to do it.

## 1. Timeline

| Stage          | Starts when                                  | In this plan |
| -------------- | -------------------------------------------- | ------------ |
| Signups open   | the event is created                         | yes          |
| Running        | start time                                   | yes          |
| Finished       | end time (start + duration)                  | yes          |
| Signups closed | the lock: 12 hours before the start (EV-D12) | step 3a      |
| Cancelled      | an organizer cancels                         | later        |

- **Finished comes from the clock**, for every format. Nobody presses it.
- **Finished does not lock scoring.** Missing scores can still be entered
  after the end. Scores lock when ratings are applied (as today's Finish
  does).
- **Wrapped up** is worked out, not pressed: finished, and no required to-do
  left (§5).

## 2. The finished rule

- **Start:** `date` + `time` in Europe/Amsterdam. `time` missing → 19:00.
- **End:** start + `duration` minutes. `duration` missing → 90.
- **Finished:** now ≥ end, **or** `status = 'completed'`.

The database (`private.event_finished`) and the client (`isEventFinished`)
implement the same rule and are tested against the same cases (C-4).

Production at plan time: every event has a time in `HH:MM` and a duration,
so neither default changes any existing event.

### What `status` means after this

| Value       | Meaning                                                             |
| ----------- | ------------------------------------------------------------------- |
| `upcoming`  | default; says nothing about where the event is                      |
| `active`    | unused: no row has it and nothing writes it. Left in the constraint |
| `completed` | ratings applied (Americano only). Scores locked                     |

`completed_at` is when ratings were applied. King of the Court is never set to
`completed`.

## 3. What Finished changes, reader by reader

### Database

| Function                                                                                     | Today                                             | After                                                                                        |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `private.has_played_night`                                                                   | registered in a `completed` event                 | registered in a finished event; since EV7 a `tournament` or `seed` rating event only (EV-D8) |
| `private.in_live_event`                                                                      | date ≤ today and not `completed`                  | date ≤ today and not finished                                                                |
| `private.delete_account`, `private.deletion_summary`, `public.admin_list_deletion_followups` | spots in events not `completed` count as upcoming | spots in events not finished                                                                 |
| `public.get_my_team_invites`                                                                 | hides `completed` events                          | hides finished events                                                                        |
| `public.register_for_tournament`                                                             | no check                                          | a player is refused once finished; an admin as today                                         |
| `public.register_team_for_tournament`                                                        | refuses `completed`                               | a captain is refused once finished; an admin as today                                        |
| `private.send_tournament_reminders`                                                          | `status = 'upcoming'`                             | not finished                                                                                 |
| `public.tournament_start_ts`                                                                 | missing time → 00:00                              | missing time → 19:00, as the client                                                          |

**Superseded by the lock (EV-D12, PLAN EV12):** from the lock, no admin path
edits the registration list either. Until EV12 ships:

**Admin paths keep today's gate** (`status = 'completed'`, so ratings applied):
`admin_transfer_registration`, the admin side of `change_team_partner`,
`register_*` on behalf, `cancel_registration`. After the end an admin may
still need to fix who played before applying ratings: the rating update
refuses a player who isn't registered.

**`has_played_night` means played a rated event (EV7, EV-D8).** It is a
ratings rule only. From EV1 to EV7 it held from the end of any event. Since
EV7 it holds once a `tournament` or `seed` rating event is written, so from
applying ratings: a Playtomic level changed between the end and applying
ratings leaves the levelling start in place (signup-revamp D-6), and King of
the Court and signup-only events never count.

**Known gap, left as is:** `send_tournament_reminders` (its window and the
date in the email) and `private.auto_close_started_transfers` still read a
missing time as 00:00 inline. No event has a missing time.

`private.record_deletion_followups` doesn't read tournament status (it
searches free text), so it needs no change.

**Player paths are already closed** before the start and need no change:
transfers, partner changes and team cancels close 12 hours before
(`tournament_transfers_closed`); `respond_to_team_invite` refuses once
started. `admin_apply_tournament_ratings` already refuses a second apply.

After this, a past King of the Court left `upcoming` takes no signups and no
longer blocks account deletion. From EV1 until EV7 a spot in it also counted
for `has_played_night`, as a spot in any completed event had before EV1
(EV-D8). Deleting an account between the end and applying ratings is fine:
the deleted-player trigger still lets ratings be written (account-deletion
DESIGN §2).

### Client

| Code                                                      | Today                                                        | After                                                                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isEventOver` (`eventPhase.ts`)                           | Americano: `completed`. KotC: clock                          | `isEventFinished`: §2 for every format                                                                                                             |
| `eventTimeGroup`                                          | `awaitingResults`: an Americano past its date, before Finish | `awaitingResults`: finished, ratings still to apply; `finished`: the rest. On the event day an Americano moves to Past at its end, not at midnight |
| `eventPhase` (Americano)                                  | `social`/`revealed` only once `completed`                    | `social`/`revealed` once finished                                                                                                                  |
| `resultsWithheld` (`resultsPhase` had no caller and goes) | withheld only between `completed` and the reveal             | §6: withheld until revealed, for presets that reveal                                                                                               |
| `hasLiveScores`                                           | until `completed`                                            | unchanged meaning: until ratings applied                                                                                                           |
| Run of show "Finish tournament"                           | applies ratings, sets `completed`                            | "Apply ratings", same writes; a to-do (§5)                                                                                                         |

- **An overrunning night stays `live`:** up to 3 hours past the end (past
  midnight too), with matches still unscored and ratings not applied.
  Players keep landing on their matches. After that it's `social`, scored or
  not.
- **Home banners** for a rated event still wait for ratings to be applied
  (`eventTimeGroup` = `finished`): before that, standings are partial.
- **Admin roster controls** (add player or team, cancel, transfer, team
  lists) read one rule, `isRosterLocked` (EV-D3).
- **The client reads the start in the viewer's own timezone**, the database
  in Europe/Amsterdam. Accepted: members are in the Netherlands, and the
  server decides.
- **Start times are read the same on both sides:** `HH:MM` or `HH.MM`,
  00:00–23:59. Anything else (missing, blank, "7pm", "20") means 19:00. The
  event form only saves `HH:MM`. `isTransferWindowClosed` uses the same parse.
- **The You tab** offers no Register, waitlist or Register again once the
  event is finished.
- **An Americano with no schedule never wraps up** (scores to enter). The
  signup-only preset is the fix for that use.

Callers of `isEventOver` (Home banners and streak, account stats, event cards,
registration, team lists, public event page) keep their logic and get the
shared rule.

## 4. Presets

A preset is a fixed set of parts (C-3):

| Part            | Americano (`lobster_matching`)            | King of the Court (`king_of_court`) | Signup only (`signup_only`) |
| --------------- | ----------------------------------------- | ----------------------------------- | --------------------------- |
| Entry           | solo                                      | team (pair)                         | solo                        |
| Play            | rounds, rotating partners, drawn up front | not recorded in the app             | none                        |
| Scoring         | points per match                          | final placings                      | none                        |
| Standings shown | on reveal                                 | on save                             | none                        |
| Ratings         | on                                        | off                                 | off                         |
| Extras          | Oscars, raffle                            | Oscars, raffle                      | raffle                      |

Signup only (EV-D9) is an event the app signs people up for and nothing
else: no Schedule, Results ranking or Oscars, and players see no format line.

Code that today asks `isKingOfTheCourt` to decide a lifecycle question asks
the preset part instead (`ratingsOn`, `standingsShown`, `recordsMatches`).
Other format branches (draws, forms, cards) move when a new preset needs them.

## 5. To-dos after an event

| If the preset has         | To-do                | Required | Done when                  |
| ------------------------- | -------------------- | -------- | -------------------------- |
| recorded matches          | enter missing scores | yes      | every match scored         |
| ratings on                | apply ratings        | yes      | `status = 'completed'`     |
| standings shown on reveal | reveal standings     | yes      | `results_shared_at` set    |
| final placings            | save placings        | no       | some team has a final rank |
| Oscars, raffle            | run and publish      | no       | as the run of show today   |

Signup only has no to-dos: it is wrapped up once finished.

- **Wrapped up:** finished, and every required to-do done.
- Admin's "Needs attention" lists each finished event not wrapped up, one row
  per event, linking to its run of show.
- The run of show lists the to-dos. Its order and the Oscars and raffle
  steps stay as they are; only "Finish tournament" becomes "Apply ratings".
- An unscored match blocks "Apply ratings", as it blocks Finish today.

## 6. Who sees standings

- **On reveal** (Americano): players see the final ranking only once
  `results_shared_at` is set. Admins always see it. This holds before the
  end too: today a player who opens `/events/:id/results` during the event
  sees the ranking, because "withheld" only starts at `completed`.
- **On save** (King of the Court): public once saved, as today (D-026 in
  `docs/team-events/`).
- Players' own match scores stay live, as today.

## 7. Later, not in this plan

Signups closed (close time), cancelled events, minimums, walk-ins (beyond
replacing a no-show, §8), round-by-round draws, live standings, more presets. Each gets its own plan or
plan section when it starts.

## 8. Replace a no-show (step 3a)

When a player doesn't show, or leaves halfway, an admin puts someone in their
place for the rest of the night (EV-D11). Built only for events that record
matches (Americano).

- **From the lock only** (Principles 3 and 4). Before it, a spot that changes
  hands moves on the registration list, by transfer or cancel, never to a
  guest. From the lock, a dropout is a no-show and is replaced.

- **Not a transfer.** The player out keeps their registration and its payment
  status: they still owe. The player in gets no registration, so capacity
  doesn't change, and a guest is never charged.
- **Only unscored matches move.** The player in takes the player out's place
  in the event's matches without a saved score (C-8). Scored matches stay with
  whoever played them, so leaving halfway is the same action as not showing.
- **No-show.** `registrations.no_show_at` is set when, after the replace, the
  player out has no scored match in the event. The row stays `registered`.
  Someone who left halfway gets no mark.
- **The player in** is a member (an active account with a level, as every
  spot needs) or a guest.
- **Slot for slot.** The player in takes each of the player out's unscored
  places, whatever their level. A redraw on the night isn't part of the
  design (EV-D11).
- **A guest** is a `players` row with status `guest`: the first name the admin
  types, no email, no account, never registered. Guests stay out of member
  lists, pickers, Community, profiles, emails, signup name checks and anything
  signed-out visitors read. The schedule and results name them from the
  roster, without a profile link.
- **Ratings** (EV13): Apply ratings takes its players from the matches and
  skips any match with a guest. A member sub is rated; a no-show isn't.
- **Who's in a match is the record.** After a replace, the matches say who
  played and the registrations say who signed up and owes.

### Where players are named

- **Schedule and results** name every id in a match from the full roster
  (`usePlayers`, the `players_public` view), so a sub or a guest is named
  without a registration. Apply ratings takes its players from the scored
  matches without a guest (EV13); the generator's player list comes from
  `registered` rows.
- **Standings** seed from `registered` rows that aren't no-shows (EV-D13) and
  add every id in the event's scored matches, then name them from the
  roster.
- **Signed out,** no page shows a player name: anon reads no player table or
  view, the guest event page shows event facts only, and link previews and
  share images read event columns only (`api/_lib/eventPreview.ts`).
