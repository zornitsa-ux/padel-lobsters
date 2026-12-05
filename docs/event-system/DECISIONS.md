# Event system: decisions

## EV-D1 Finished comes from the clock, for every format (2026-11-27)

**Decision:** an event is finished at its scheduled end (start + duration),
or once its ratings are applied, whichever comes first. One rule, in the
database and the client (DESIGN §2).

**Why:** the database read `status = 'completed'` in a dozen places, but
nothing sets it on King of the Court. A past King of the Court stayed
"upcoming" to the database: it didn't count as a played night, blocked
account deletion for everyone in it, and needed completing by hand.

**Supersedes:** in `docs/team-events/DECISIONS.md` D-026, "Americano is
still over only when finished". The rest of D-026 stands: nobody presses
Finish on King of the Court, and its standings are public once saved.

## EV-D2 `completed` means "ratings applied" (2026-11-27)

**Decision:** `status = 'completed'` stays, written only by applying ratings
(today's Finish, renamed "Apply ratings"). It locks scores as today. It no
longer means "over".

**Why:** the ratings double-apply guard, live-score sync and score locking
already key off it. Renaming the column or its values buys nothing now.

## EV-D3 Admin paths keep today's gate (2026-11-27)

**Decision:** player signups are refused once an event is finished. Admin
transfers, partner changes, signups on behalf and cancels stay open until
ratings are applied, as today.

**Why:** after the end an admin may still need to fix who played before
applying ratings, and the rating update refuses a player who isn't
registered. Player-side changes already close before the start.

## EV-D4 A missing start time means 19:00 everywhere (2026-11-27)

**Decision:** `tournament_start_ts` defaults a missing time to 19:00, as the
client does, instead of 00:00.

**Why:** the finished rule must agree on both sides. No production event has
a missing time, so no cutoff moves.

## EV-D5 Standings are withheld by preset, not by status (2026-11-27)

**Decision:** for a preset that reveals standings (Americano), players see
the final ranking only once it's revealed, from creation on. Before, it was
withheld only between Finish and the reveal.

**Why:** with Finished from the clock, an Americano past its end but not yet
revealed would otherwise show its ranking on Home and in past results. It
also closes the results route during the event.

## EV-D6 Today's formats become presets first (2026-11-27)

**Decision:** Americano and King of the Court are described as presets
(parts: entry, play, scoring, standings, ratings) before any new format is
added, and lifecycle code reads the parts instead of `isKingOfTheCourt`.

**Why:** new formats then add a preset rather than
another branch in each of about 30 files.

## EV-D7 The cancel time is stamped by a trigger (2026-11-27)

**Decision:** `registrations.cancelled_at` is set by a trigger whenever a row
becomes `cancelled`, not by each cancel path.

**Why:** seven functions write `cancelled` today. One trigger can't be
forgotten by the next one, and none of the large functions has to be
recreated.

## EV-D8 Played a rated event (2026-11-29)

**Decision:** `private.has_played_night` means **played a rated event**: a
`tournament` or `seed` rating event. A spot in a finished event no longer
counts. The function keeps its name.

**Why:** it is a ratings rule only. It decides whether a learned rating is
kept or replaced by a new start (value and uncertainty): when the Playtomic
level changes, the rating is reset to it unless the player has a levelling
start and hasn't played a rated event (signup-revamp C-7); and a player with
no level who answers the levelling questions keeps their learned rating only
if they have played one. King of the Court and signup-only events write no
rating events, so after EV1 a spot in them would have protected a rating
that play never taught.

**Supersedes:** in DESIGN §3, "registered in a finished event" for
`has_played_night`, and counting it from the event's end. The comment in
`complete_levelling` (`20261124130000`) that a captain-added partner who
played keeps their rating is out of date: a team night writes no rating
event.

## EV-D9 Signup only (2026-11-30)

**Decision:** a third preset, `signup_only`, for events the app signs people
up for and doesn't run (Jon):

- **Solo only for now.** Pair entry comes later, when an event needs it. The
  database refuses `entry_mode = 'team'` for it.
- **Named "Signup only" in the event form,** with no format line shown to
  players: cards, Info, the signed-out page, the share message, calendar
  invites, the link preview and the share image all leave it out.
- **The raffle only, no Oscars.** A preset part (`oscars`) says so, and the
  tabs and run of show ask it.

**Why:** organizers were creating an Americano for these and ignoring its
schedule, which left a Schedule tab, a results card and "Enter scores" to
wrap up on an event that had none. A preset with no play, scoring or
standings has no to-dos, so it wraps up when it ends.

## EV-D10 Convert one past event by hand (2026-11-30)

**Decision:** one past Americano that was used for signup only becomes a
signup-only event through a one-off data fix, not by loosening the form's
format lock (Jon). Only its format changes. Its matches (all 0–0, stored as
completed) were then deleted by a second one-off fix Jon ran (Jon, 30 Nov: no
way to recover them).

**Why:** the format lock protects events people have signed up for; opening
it for one event would open it for all. A one-off fix runs by hand (repo
CLAUDE.md), rehearsed on a copy of production first.

## EV-D11 Replace a no-show: not a transfer, guests not placeholders (2026-12-01)

**Decision (Jon):** keep it as simple as possible: a smooth night and accurate
records, not a walk-in system. When a player doesn't show, an admin replaces
them with a member or a guest.

- **Not a transfer.** The no-show keeps their registration and payment
  status (they still owe). The sub gets no registration, so capacity doesn't
  change, and a guest is never charged.
- **Unscored matches only.** The sub takes the original's place only in that
  event's matches without a saved score. Scored matches stay with the
  original, so someone leaving halfway is covered by the same rule.
- **No-show record:** `registrations.no_show_at`, set when the replaced
  player has no scored match in the event. The row stays `registered`.
- **Guest:** a `players` row with status `guest`, first name only, no email,
  no account.
- **Ratings** (EV13): Apply ratings takes its players from the matches and
  skips any match with a guest (Jon, 25 Nov: matches with a walk-in never
  count for ratings). A member sub is rated; the no-show isn't.
- **An admin can't cancel a player who is on the saved schedule;** they
  replace them instead.

Added the same day (Jon):

- **From the lock only** (EV-D12). Someone replaced ahead of the night is a
  transfer, never a guest: the replace refuses before the lock.
- **The guest fills each of the no-show's spots,** even at a different
  level. Matches with a guest don't count for ratings, so an uneven match
  costs nobody their rating. No redraw on the night and no logic to block
  one: it has never been needed, and admins won't redraw by then.
- **A member sub needs a level,** as every spot and transfer does: they are
  rated, and one rule for everyone on a court is the predictable one. A guest
  needs none, because a guest's matches are never rated.

**Why:** a transfer moves the spot and the payment, which is wrong for a
no-show who still owes and for a stranger who walks in. The matches already
say who played, so moving only the unscored ones keeps the record true
without a second roster. A new status, not `placeholder`, because signup
refuses any name that matches a placeholder: a guest "Alex" would block the
next real Alex from signing up.

## EV-D12 The lock: the list until 12 hours before, then the schedule (2026-12-01)

**Decision (Jon):** an event has two records of who is in it, and the clock
decides which one is in charge (DESIGN, Principles):

- **Until the lock** (12 hours before the start), the registration list:
  signups, the waitlist, transfers and cancels.
- **From the lock**, the schedule: the list is frozen, the schedule is drawn
  from it, and who plays changes only by Replace (EV-D11).

And, the same day:

- **Signups and the waitlist close at the lock,** shown to players as the
  time registration closes.
- **A dropout after the lock is a no-show:** they keep the spot and still
  owe; a member or a guest takes their place.
- **No schedule is drawn before the lock.** It is drawn from the final list,
  so nothing can leave it out of date.
- These are the principles new event work is measured against, and how the
  event system is explained to admins.

Added the same day (Jon): "Close them at the lock. From the lock onward only
Admins can make changes." A player changes nothing from the lock: declining a
transfer, withdrawing their own offer, and accepting or declining a team
invite are refused too. Admins keep Replace (EV14), the King of the Court
partner change, cancelling a pending offer, and payments. Payments stay open
to players as well (Principle 6).

And two more calls the same day (Jon):

- **King of the Court:** from the lock, an admin's partner change counts as
  accepted, since nobody can accept from then on. Before the lock the new
  partner accepts as before.
- **Account deletion waits from the lock** until the event is over, not only
  from the event's day: deleting cancels the member's spot, and from the
  lock the list is frozen (`in_live_event`, account-deletion DESIGN §2.1).

**Why:** each action used to change the list, the schedule or both, at any
time, so every new action multiplied the cases to patch (a cancel leaving a
player in the matches, a transfer to a sub, a redraw bringing a no-show
back). With one record in charge at a time, each action belongs to one side
of the lock and they never meet. Twelve hours is the line players already
had for transfers, partner changes and team cancels.

**Supersedes:** EV-D3's admin gate for edits to the registration list (they
now close at the lock, not when ratings are applied: Replace and ratings
from the matches cover fixing who played), and the player signup gate in
EV-D1 and C-7 (closed at the lock, not at the end). King of the Court has no
schedule: until it gets one, an admin partner change after the lock is how
it replaces a player (PLAN, step 3a "Later").

## EV-D13 No-shows are left out of the standings (2026-12-01)

**Decision (Jon):** the final ranking lists everyone registered except a
no-show (a registration with `no_show_at`), then adds whoever is in the
event's matches. A sub appears from their matches. Someone registered who
played no match and wasn't replaced still appears last with no games.

**Why:** the schedule is the record of who played (Principle 5). A no-show
didn't play, and their sub already holds their place in the ranking; listing
both would show one spot twice.

## EV-D14 Mexicano: no rounds setting (2026-12-01)

**Decision (Jon):** a Mexicano has no number of rounds. The event keeps its
duration, and the organizer draws round by round until time is up.

**Why:** each round is drawn from the standings after the last, so a count
set ahead would only be a guess. Time is what the club books.

## EV-D15 Mexicano: always to 24 points (2026-12-01)

**Decision (Jon):** every match is played to 24 points in total; there is no
setting. A total below 24 is accepted, for a match stopped at the time cap.

**Why:** one rule everyone knows, and the time cap is how the night keeps
to its booking.

## EV-D16 Mexicano: round 1 by the matchmaker's level (2026-12-01)

**Decision (Jon):** round 1 groups players by the level the Americano
matchmaker uses: the learned rating, else the Playtomic level.

**Why:** there are no standings before round 1, and the learned rating is
the best guess the app has. One level for both formats.

## EV-D17 Mexicano: sit-out ties broken by a recorded shuffle (2026-12-01)

**Decision (Jon):** who sits out goes to those who have sat least. Ties are
broken by a seeded shuffle, and the seed is recorded with the draw.

**Why:** fair over the night, and a draw can be checked afterwards from its
seed.

## EV-D18 Mexicano: ranked by average points per match (2026-12-01)

**Decision (Jon):** the standings, for the draw and for the final ranking,
rank by average points per match, then win share (wins over matches played,
a 12–12 draw counting half), then head to head.

**Why:** sit-outs and players who leave early play different numbers of
matches, so totals would reward staying on court rather than playing well.

## EV-D19 Mexicano in player stats: results only, for now (2026-12-01)

**Decision (Jon):** a Mexicano match counts in player stats as played, won
or lost. Its points stay out of point totals and averages. A match of an
event not in the loaded list adds no points either, since it could be a
Mexicano.

**Why:** a match to 24 and an Americano match to a time limit score on
different scales, so mixing their points would skew averages. A stopgap:
Jon wants player stats revisited for the new event types later.

## EV-D20 Mexicano: a player with no match yet counts as the field's average in the draw (2026-12-01)

**Decision (Jon):** a player with no scored match (they sat out round 1, or
were ticked back in) counts as the field's average for the next draw only.
In the shown standings they sit last until they play.

**Why:** they have no average of their own. The middle of the field is the
fairest guess for whom they play next, and the shown standings only list
what was played.

## EV-D21 Mexicano: ties left after head to head, in the draw (2026-12-01)

**Decision (Jon):** in the draw only, players still tied after head to head
are ordered by level, then by the seeded shuffle recorded with the draw
(EV-D17). The shown standings keep them on a shared place.

**Why:** the draw needs a single order; level is the next best measure, and
the shuffle keeps the last step fair and checkable.

## EV-D22 The raffle and the Oscars are for who took part (2026-12-01)

**Decision (Jon):** a member sub who played joins the raffle draw and the
Oscars vote, as voter and nominee; the no-show they replaced leaves both.
Guests are never in either. One rule says who took part (C-15).

**Why:** the schedule is the record of who played (Principle 5). The raffle
and the Oscars are for the people at the night, and a no-show wasn't there.

## EV-D23 The attendance streak counts nights taken part in (2026-12-01)

**Decision (Jon):** a no-show night doesn't count as attended and breaks the
streak; a night as a member sub counts. The same rule as EV-D22 (C-15).

**Why:** the streak rewards turning up. Registering and not coming isn't
turning up, and stepping in for someone is.

## EV-D24 Mexicano: left out of round 1 is a no-show (2026-12-05)

**Decision (Jon):** saving round 1 of a Mexicano marks every registered
player (an active spot, not the waitlist) left out of its list as a no-show
(`no_show_at`). Round 1 only: someone unticked in a later round has played
and stays in. Ticked back in later, they take part through their matches.

**Why:** round 1 is drawn when the night starts, so a registered player not
in it didn't come. Without the mark they counted as taking part (raffle,
Oscars, streak) and showed last in the standings, and from the lock no
cancel is left to fix it (EV-D12).
