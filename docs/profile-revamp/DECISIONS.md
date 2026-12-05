# Profile revamp: decisions

Code-facing choices. Product calls were made by the owner (Jon, 5 Dec 2026);
the ones the code depends on are restated here.

**PF-D1 Two views.** Your profile at its own route, and someone else's at
`/community/:id`. The admin section on someone else's profile is unchanged.
(Jon, 5 Dec 2026.)

**PF-D2 What goes.** The Lobster Review, the War Cry tagline, Best partner,
Jinx partner and Nemesis on the public page, and the birthday on the profile.
(Jon, 5 Dec 2026.) Head to head goes from the public page with them, as an
opponent record (PF-D5).

**PF-D3 The War Cry columns are dropped, after a delay.** Nothing reads them
once PF1 ships, and keeping unused personal text has no upside. The migration
waits a week past PF1's release: an open tab from before PF1 would still send
`tagline` to the profile RPCs, and the call would fail once the parameter is
gone.

**PF-D4 What other members see of your record.** Over the last 3 months:
events, matches W–L with the match count, and best finish. Under 10 matches:
events only. Win % only on your own profile. (Jon, 5 Dec 2026, option B.)

**PF-D5 "Only you" is a display rule.** Partner, opponent and head-to-head
records render only on your own profile. They're derived from match results
every signed-in member can already read on Results, so no new server
restriction is added; restricting the match rows themselves would break
Results.

**PF-D6 The league stays out of event totals.** A league season is a record
of its own (partner, group, W–L), not an event night. Mixing set-based league
matches into event W–L would be the cross-format adding the plan avoids.

**PF-D7 No new stored data.** The record is derived on the client from rows
that already exist; the marker comes from a read-only RPC. Account deletion
needs no new wipe, only the lists skipping deleted members.

**PF-D8 The marker uses the played-night rule.** `private.has_played_night`
already decides who levelling treats as new (EV7), and counts seed ratings, so
members from before the app aren't marked. A member who no-showed at their
first event counts as having played a night and loses the marker: rare, and
the same rule levelling uses.

**PF-D9 No message button on profiles.** There's no member-to-member contact
today: phone numbers are revealed to admins only. Adding one is a privacy
change, not part of this plan.

**PF-D10 "This season" is the calendar year.**

**PF-D11 Your profile's path is `/account/profile`.** It belongs with
Account, takes no id, and counts apart from other members' profiles in
analytics.
