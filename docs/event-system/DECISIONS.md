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

## EV-D10 Convert one past event by hand, matches kept (2026-11-30)

**Decision:** one past Americano that was used for signup only becomes a
signup-only event through a one-off data fix, not by loosening the form's
format lock (Jon). Only its format changes. Its matches (all 0–0) stay until
an organizer decides whether to delete them; meanwhile the event's own pages
don't show them, and player stats still count them, as they do today.
Nothing in the app can delete an event's matches once it is signup-only, so
deleting them would be a second one-off fix Jon runs.

**Why:** the format lock protects events people have signed up for; opening
it for one event would open it for all. A one-off fix runs by hand (repo
CLAUDE.md), rehearsed on a copy of production first.
