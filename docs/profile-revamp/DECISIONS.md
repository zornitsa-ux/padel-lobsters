# Profile revamp: decisions

Code-facing choices. Product calls were made by the owner (Jon, 5 Dec 2026);
the ones the code depends on are restated here.

**PF-D1 Two views.** Your profile at its own route, and someone else's at
`/community/:id`. The admin section on someone else's profile is unchanged.
(Jon, 5 Dec 2026.)

**PF-D2 What goes.** The Lobster Review, the War Cry tagline, Best partner,
Jinx partner and Nemesis on the public page, and the birthday (PF-D12).
(Jon, 5 Dec 2026.) Head to head goes from the public page with them, as an
opponent record (PF-D5; Jon, 5 Dec 2026, plan review).

**PF-D3 The War Cry columns are dropped in the cut.** (Jon, 5 Dec 2026, plan
review: now, not a week after the cut.) Keeping unused personal text has no
upside. That covers `players.notes` too: it holds the lobby prompt answers
given at signup or in the admin form, the same War Cry text under another
column. The client deploys on merge and the migration runs later, so the PR
works in both orders: the new client only stops reading and sending, and the
functions ignore payload keys they don't know. A tab opened before the merge
still selects `tagline`, `tagline_label` and the birthday columns from
`players_public` by name, so its roster read fails once the release has run,
until it reloads. No null stand-ins for it (Jon, 5 Dec 2026): traffic is low
and the release runs close to the merge.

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

**PF-D8 New means "hasn't taken part in a finished event".** Taken part is
C-15's rule (`private.event_participants`) in a finished event, any format,
or a seed rating, so members from before the app aren't marked.
`private.has_played_night` isn't used: it counts rated events only, so the
marker would stay after a King of the Court, Mexicano or signup-only night,
and until ratings are applied. A no-show hasn't taken part, so they keep the
marker for their next event.

**PF-D9 No messaging other members.** (Jon, 5 Dec 2026, plan review: the
mockup's WhatsApp button was wrong.) No message button on profiles; phone
numbers stay admin-only.

**PF-D10 "This season" is the calendar year.**

**PF-D11 Your profile's path is `/account/profile`.** (Jon, 5 Dec 2026, plan
review.) It belongs with Account, takes no id, and counts apart from other
members' profiles in analytics.

**PF-D12 Birthday leaves public view but is kept.** (Jon, 5 Dec 2026, plan
review.) Members no longer see each other's birthday: the day and month go
from the profile and from `players_public`. The full date stays in
`players`, asked at signup and editable in Account and the admin form, for
private birthday gifts and for demographics. Country stays (Jon, 5 Dec
2026). The unused `playtomic_username` is dropped: nothing asks for it and
it's empty.
The admins' Upcoming birthdays card on Home goes too (Jon, 5 Dec 2026). How
the birthday is used is disclosed on the privacy page once it has a purpose.

**PF-D13 "Near your level", not level bands.** (Jon, 6 Dec 2026.) Playtomic
levels are rough, and any fixed band edge splits players who are close (a
2.8 and a 3.1). Community's level filter is one chip: members within 0.5 of
your own level, either way. Checked against production (active members,
counts only): a typical member sees about 66 others at 0.5, against 96 at
0.75 and 50 at 0.4; 2 members see fewer than 10. The level badge keeps its
colours; the league's Beginner, Intermediate and Advanced (KNLTB grades,
picked by the team) stay as they are.
