# Growth: plan

Status is tracked outside the repo; this plan holds the work breakdown and how to do it. The why and the findings are in
[`CASE-STUDY.md`](./CASE-STUDY.md).

**Goal.** More new players at their first event. Make every event link
shareable, readable without signing in, and one tap from registering.

**Focus: Phase 1 (shareable event page).** Phase 2 waits until Phase 1 has
shipped and the funnel has been measured.

**Constraints**

- **Migrations:** review → merge → `npx supabase db push --remote` from `main`
  (CLAUDE.md). There are no MCP or dashboard writes to production.
- **Testing is local only** (local stack plus `npm run rehearsal:sync`).
- **No player names, emails or IDs** on public surfaces, in previews, or in
  commits.
- **No sign-in-facing release within 3 days of a tournament.** Events are on
  15 Nov and 29 Nov 2026.
- One task = one branch off `main`.

---

## Phase 1: shareable events (the leak)

| #   | Task                        | What ships                                                                                                                                                                                                                                                                                                                                                              |
| --- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Public event page           | Guests see the upcoming events list (`/events`, upcoming only) and `/events/:id/info`: a read-only card (name, date, time, location, format, price, spots left) plus a "Join to play" CTA, or "Join to get on the waitlist" when full. Other tabs stay protected. See G1 notes.                                                                                         |
| G2  | Link previews               | Per-event `og:title`/`og:description`/`og:image` for `/events/:id*`, with a generated image (date, format, venue). No live spot count, because previews are cached. Check it in the WhatsApp and Instagram link preview. See G2 notes.                                                                                                                                  |
| G3  | Signup returns to the event | CTA → signup carrying the event as the return path (`returnPath.ts`), also when the email link opens in another browser. Land on the event's Info tab with the sign-up action on screen (or the waitlist action, if it's full). See G3 notes.                                                                                                                           |
| G4  | Share button                | `ShareEventButton` opens an in-app `ShareSheet`: the message, then `navigator.share` (where available), copy message and copy link. See G4 notes. Shown on the event page for members and admins. The admin version has a longer "announcement" text for WhatsApp, plus "Download image", which serves the G2 preview image for an Instagram story with a link sticker. |
| G4b | More places to share        | A full-width "Share with friends" variant, then share right after signing up (`JoinEventCard` registered state), after an admin creates an event, in the event header on every tab while sign-ups are open (`EventShell`), and on the You tab. Then the signed-out event page. The Manage tab ("Fill the spots") was dropped. See G4 notes.                             |
| G5  | Attribution                 | Shared URLs carry `?src=` (`wa`, `ig`, `share`) and `?ref=` (the sharing member's opaque referral code, never a player ID). Stored on signup (`players.signup_source`, `referred_by`) and on the registration. Admin view: signups and first events by source.                                                                                                          |
| G5b | Traffic funnel              | Vercel Web Analytics (free on Hobby): page views of the signed-out steps only (landing, events list, event page, join), query strings dropped. Members' views go under `/m` (usage-analytics UA1). Signups and registrations are counted in Supabase. See G5b.                                                                                                          |

**Order:** G1 → G2 → G3 → G5 → G4. G2 needs G1, because a preview that opens
to a sign-in wall wastes the tap. G5 ships before G4, so shares are counted
from day one. On 7 Nov the owner took the G4 share sheet and G4b first. G5b
(traffic funnel) is back in scope for later.

**Done when:** a logged-out phone opens a WhatsApp-shared event link and sees
a rich preview, then the event details. It can sign up and be registered
without hunting for the event again, and the admin can see the signup's
source.

### G1 notes

- **Data access.** Guest pages read only event facts (an explicit column
  list, never `*`, no payment link or courts) and spots taken from the
  existing `public_tournament_registration_counts`. They never read
  registrations or player data, so they keep working when anon database
  access is tightened. That tightening is a separate project (owner decision,
  4 Nov), not part of G1. See #150 and "Anon lockdown (#150)".
- **Join.** "Join to play" goes to `/events/:id/join?signup=1`, a protected
  route. The gate opens in signup mode, and once signed in the route forwards
  to the event's info page. "Sign in" uses the same route without `signup`.
- **Routing.** `isPublicPath` matches fixed prefixes only. Adding `/events`
  as a prefix would make every sub-tab public (schedule, results, Oscars). G1
  adds exact matches for `/events`, `/events/:id` and `/events/:id/info`,
  with tests for the protected tabs.
- **Events list for guests.** Upcoming events only: no past events or
  results. Gives Instagram a bio link that never goes stale.
- **No level on the public card** for now. Events have no level field, and
  the owner chose to leave it off.
- **Full events.** The card shows "Full" and "Join to get on the waitlist".
  Signup continues to the event's waitlist (G3).

### G2 notes

- **Crawlers only.** `vercel.json` sends link-preview crawlers (WhatsApp,
  `facebookexternalhit` for Facebook and Instagram, iMessage, Telegram,
  Discord and others) on `/events/:id` and `/events/:id/info` to
  `api/event-preview`. People, including Instagram and Facebook in-app
  browsers, get the app as before. Search crawlers (Googlebot, Applebot) are
  left out so they index the app. A person matched by mistake is sent on to
  the link they opened, query included, with `?app=1`, which the rule skips.
- **Tags and image.** The function reads event facts only (name, date, time,
  venue, format) and returns `og:*` tags. `api/event-image` renders the
  1200×630 card. Its URL carries a version from those facts, so it's cached
  hard and an edited event gets a new image; any other URL for the event
  (wrong version, extra params) redirects to the current one, so only real
  events render, once per version. No spot count (cached). Started, finished
  or past events say sign-ups are closed, judged by Amsterdam's date. The
  logo is inlined, so a render fetches nothing.
- **Fallback.** `index.html` carries site-wide tags (from `siteMeta.js`),
  used for every other link, and by the function when the event is unknown,
  or Supabase fails or takes over 2.5s. After a Supabase failure the page
  isn't cached. The image function sends an unknown id to the static
  `logo-hd.png`, and answers a Supabase failure with an uncached 503, so a
  crawler retries rather than keeping a wrong image.
- **Not covered:** links to the other event tabs (schedule, results) get the
  site card. Those are for members, not sharing.
- **Font.** The card uses the regular weight `@vercel/og` ships with, so no
  font file is bundled.
- **Node.js runtime.** The functions export `{ fetch }` and run as plain Node
  ES modules, so relative imports carry a `.js` extension (a test enforces
  it). Vercel's file tracer maps `.js` to a `.ts` source but not to `.tsx`,
  so the share card lives in `api/event-image.tsx` itself.
- **`@vercel/og` is pinned to 0.11.1.** Every 1.0.x release crashes when
  loaded as an ES module in Node (`Dynamic require of "fs"` from its bundled
  `harfbuzzjs`). Retest before upgrading.
- **Check after deploy.** The functions read `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY` at runtime from the Vercel project env. Paste an
  event link into WhatsApp, or `curl -A WhatsApp/2 <event url>`.
- **Region.** The functions run in `fra1` (Frankfurt), set by `regions` in
  `vercel.json`: EU processing, and the nearest Vercel region to the Supabase
  database in Zurich. Hobby allows one region.

### G3 notes

- **Checked end to end** (e2e `signup-to-event.spec.ts`, phone-sized): a new
  account by code, a new account by the email link opened in another browser,
  a full event (waitlist), an existing member signing in, and a team event.
  The code path and a same-browser link already returned to the event (G1).
- **Fixed: the email link in another browser.** The link said `next=/home`,
  and the return path lived only in the first browser's storage, so signing up
  in Instagram's in-app browser and tapping the link in Mail lost the event.
  `requestEmailCode` now sends the current page as `emailRedirectTo`, and the
  magic-link and signup templates add it to the link as `return_to`
  (`{{ .RedirectTo | urlquery }}`, so a page with several query params comes
  back whole). `AuthConfirm` keeps only its path (never `/` or `/auth/*`) and
  puts it first, since it belongs to the link being opened; then the saved
  path, then `next`. If GoTrue drops it (not on the redirect allow-list) it
  sends the site URL, which is ignored. The hosted allow-list is the
  production origin `/**` (pin-auth-removal DESIGN §2). Either deploy order is
  safe: app first sends no `return_to` to old templates; templates first get
  the old `/auth/confirm` URL, which is ignored.
- **Security (7 Nov).** Anyone can ask GoTrue to email a sign-in link to
  any address, with any allow-listed `redirect_to`, so `return_to` is chosen
  by whoever asked for the email. That's acceptable because:
  - it's reduced to an in-app path by `safeAppPath` (`src/lib/safePath.ts`):
    the browser's own URL parser resolves it against our origin and anything
    on another origin is rejected (`//host`, `/\host`, `javascript:`,
    `data:`, whitespace tricks; unit tests). No hand-rolled string checks. The
    same helper guards the saved path, `next`, and the team-invite "Not now"
    return;
  - no page writes on load: transfers, team invites and registration all
    need a tap (checked 7 Nov). Keep it that way: a route that acts on open
    would make this a one-click attack;
  - the value is URL-encoded in the email (`urlquery`), so it can't add or
    override link params.
    The return path (saved and emailed) drops the sign-in deep link's
    `?signin=1&email=`, so no address travels in a link. The hosted allow-list
    must stay the production origin `/**` only: no other hosts, no preview
    patterns.
- **Register on screen on landing, for everyone** (owner, 7 Nov). The owner
  called the old layout a design flaw, not something to work around with a
  scroll or highlight after signup. The Info tab now puts the sign-up card
  (and the transfer card) straight under the date card, above the
  description, for individual and team events alike. At 375×667 "Register for
  this event" and "Sign up as a team" are on screen without scrolling. Nothing
  registers without a tap, and team events still open the partner picker from
  "Sign up as a team".
- **Waitlist.** "Join to get on the waitlist" uses the same join route, and a
  full event's card shows "Join the waitlist", so it needed no change.
- **Not changed:** the password-reset link (recovery) still returns via the
  saved path or `/home`.

### G4 notes

- **Member share sheet first** (owner, 7 Nov): taken ahead of G3 and G5.
  "Share" opens an in-app sheet (`ShareSheet`) showing the message, with the
  phone's share sheet (`navigator.share`, where available), copy message and
  copy link. It replaces `ShareWhatsAppButton`, which went straight to a
  `wa.me` page.
- **No direct WhatsApp option** (owner, 7 Nov, in G4b). The `wa.me` row
  didn't carry the emoji across and was clunky. Picking WhatsApp from "Share
  via…" (the phone's share sheet) works better, so the row is gone. Where a
  browser has no share sheet (some desktops), people copy the message.
- **Message** (`eventShareMessage.ts`): name, date and time, venue, format,
  price per player, spots left (or "Full, join the waitlist") and the sign-up
  link. No player names, unlike Playtomic's list of who's in: the message is
  forwarded outside the group.
- **Only while sign-ups are open.** `ShareEventButton` renders nothing once
  the event has started, finished or passed (`isOpenToJoin`, the same rule as
  the guest page and the G2 previews), because the message says "Sign up".
- **Where it shows now (G4b):** the home next-event card (icon), the
  events-list card (icon), the event header on every tab (icon, with spots
  left), "Share with friends" (full width) under "You're registered" on the
  Info tab and on the You tab (individual and team events), and a "Your event
  is live" share sheet right after an admin creates an event (skipped for a
  back-dated event). Signed-out visitors get the same header icon on the
  guest event page. The Info tab's compact share moved to the header, so the
  `compact` variant is gone.
- **Gaps found (7 Nov), for G4b, by growth impact:**
  1. Right after signing up: the card just switches to "You're registered"
     (`JoinEventCard`). This is the best moment to ask someone to bring a
     friend.
  2. After an admin creates an event: the form closes with no prompt.
  3. The event header on every tab: during the event members land on the You
     tab, where share isn't visible.
  4. The You tab, for registered players.
  5. The signed-out event page (safe, since the message has no names).
  6. The Manage tab: "Fill the spots" next to the counts.
  7. A spot freed by a cancellation with no waitlist: belongs to G9.
     Items 1 to 5 built in G4b. 6 dropped (owner, 7 Nov).
- **Not shared:** past events, partner invites (a private invite), the
  signed-out events list (its cards are already links), and the waitlist
  notice (sharing a full event only grows the waitlist).
- **Deferred** (owner, 7 Nov): the admin announcement text and "Download
  image".

### G5 notes: paused

- **Paused by the owner (7 Nov).** A build (#157, closed unmerged) tagged
  share links with where in the app they were shared from (UTM
  `utm_content`), carried the tag through join, signup and the email link,
  and stored it on the new player. The owner found it more than needed for
  now, and UTM reporting is a paid Vercel Web Analytics feature, so the
  standard-tag reason fell away.
- **Owner direction for any restart:** collect as little as needed. The
  question is where in the app links get shared from. No referral code
  (`ref`: no planned use, and a cost to maintain), no in-app admin view.
  Signups can be counted in Supabase.
- **Learned from the build, for a restart:**
  - `registrations` is readable by anon and every member, so any per-
    registration tag needs its own table, not a column.
  - New `players` columns are client-invisible (column-level SELECT on four
    columns, no UPDATE), but `get_my_profile_v2` returns the player's own row.
  - The guest `/events/:id` → `info` and `join` → `info` redirects drop the
    query string.
  - A signup tag in metadata must never be able to fail GoTrue's
    confirmation: validate in one place, store null otherwise.

### G5b: traffic funnel

**Question it answers:** do people who open a shared link become players, and
if not, where do they drop off? Everyone before signup is signed out, and
leaves no trace in the database. Signed-in activity (signups, registrations,
who played) is already exact in Supabase; members' page views are counted
apart, under `/m` (usage-analytics UA1).

**Choice (owner, 7 Nov): Vercel Web Analytics, signed-out visitors** (members
added under `/m` in Dec 2026, UA1).
Checked 7 Nov against Vercel's docs:

- **Hobby (free):** 50,000 events a month, 1-month reporting window, page
  views only. Over the limit, collection pauses; nothing is charged.
- **Paid only:** custom events (Pro) and UTM reporting (Pro plus the $10/month
  Web Analytics Plus add-on). So `share_tap` isn't measured.
- **Privacy:** no cookies; visitors are a request hash discarded after 24
  hours.
- Umami Cloud's free plan (custom events, longer retention) was the
  alternative; not chosen: another vendor for one extra number.
- **Speed Insights** (real-user load times): free tier is one overall score
  with a 10k events per 30 days cap. Later, with the perf work (owner).

**The funnel is page views, because each step has a URL:**

| Step                               | Counted by                                        |
| ---------------------------------- | ------------------------------------------------- |
| Landing / events list              | page view `/home`, `/events`                      |
| Opened a shared event              | page view `/events/:id/info` (the link redirects) |
| Tapped "Join to play" or "Sign in" | page view `/events/:id/join`                      |
| Signed up, registered              | Supabase                                          |

**How it's built**

- `PageAnalytics` (was `GuestAnalytics`, `src/features/growth/`) renders Vercel's `<Analytics>`
  in production builds only. It's a lazy chunk (≈1.5 KB gzip, not in the
  entry bundle), mounted once the session settles.
- `beforeSend` → `funnelPageView` for signed-out visitors: sends a page view
  only on a funnel path (the public pages from `authPaths.ts`, plus `/join`), as
  origin + path. The query string and hash are dropped (they can carry
  `?email=` or tokens); `/auth/*` sends nothing. Members' views go under `/m`
  (usage-analytics). The auth state is read from the auth callback's snapshot, so a view right after signing in is
  already dropped. Unit tests; checked in a production build.
- No database writes, no player IDs, names or emails, no consent banner
  needed.

**After merge (owner):** Vercel project → Analytics → Enable Web Analytics.
Done 7 Nov.

**Members' page views (UA1, Dec 2026).** Members' views are now counted too,
under a `/m` prefix with IDs collapsed, so the funnel rows above stay
signed-out only. The component is `PageAnalytics`. See
[usage-analytics PLAN](../usage-analytics/PLAN.md).

**Privacy page:** researched, still open. See "Privacy page (open)".

**Reviewing:** monthly, before the 1-month window rolls over. Copy the counts
into the owner's private baseline; keep numbers out of the repo. Compare
event-page views → join views → signups (Supabase) for the month.

### Anon lockdown (#150)

**What it fixes.** The public API key ships in every page. With it, anyone
could read registrations and payment status, matches, Oscars votes, merch
orders, old names, raffle winners, transfers, league teams, the player roster
and every event column (including the Tikkie link), because those tables'
read policies are `using (true)` and anon held SELECT.

**What signed-out visitors read now** (migration
`20261107120000_anon_read_lockdown.sql`; `supabase/tests/anon_read_lockdown.sql`
fails on anything outside this list):

- `tournaments`: the event-card columns (`PUBLIC_EVENT_COLUMNS`, link
  previews).
- `public_tournament_registration_counts`: spots taken.
- `settings`: group name and tips.
- `leagues`: name, status, `published_at`, `created_at` (Home's league card,
  name only, owner).
- `get_group_link()`: the WhatsApp link, fetched when the button is tapped.
  Owner: outsiders may join, but crawlers shouldn't find it. The hard-coded
  copy in `src/lib/whatsapp.ts` is gone; members still read it from settings.
- `signup_name_match(name)`: signup's "this name already has a profile"
  check, answering `placeholder`, `member` or `none` instead of loading the
  roster.

Members keep the access they had. Anon has no write privileges.

**App side.** Signed-out visitors on `/home` go to the public site
(`docs/public-site/`, PS6). The roster and events prefetch in `main.tsx` runs only when a
saved session exists. Settings asks guests for their columns only.

**Live 7 Nov.** Production refuses anon reads of every other table and
column; the anon column list matches the allowlist. A visitor whose saved
sign-in has expired makes a few refused member requests on the first load
(the prefetch sees the stale key); nothing is returned and the page loads.

**After merge (owner, optional):** reset the WhatsApp invite link in the group
and paste the new one in Group settings. The old link stays in public git
history.

### Privacy page (open)

Researched 7 Nov from the code, the schema and Dutch GDPR guidance. Parked as
an open planning item (owner). Not legal advice: points marked ⚖ need legal
review.

**What the app holds**

- **Account:** email and sign-in details (Supabase Auth), plus a copy of the
  email on `players`, which admins see.
- **Profile** (`players`): name, phone, gender, country, birthday,
  handedness, position, Playtomic level, and an avatar in the public
  `avatars` bucket.
- **Shown to others** (`players_public`; members only once #150 is live):
  name, avatar, gender, country, handedness, position, Playtomic level, role
  and join date. Admins also see email, phone, birthday and the learned
  rating.
- **Derived:** learned and matchmaking ratings, `rating_events`.
- **Activity:** registrations and their status history, teams, matches,
  transfers, Oscars votes, raffle wins, league teams and interests, merch
  orders, and the reminder-email log (`tournament_reminders_sent`).
- **Payments:** a Tikkie link per event and a paid flag. No bank data.
- **Given by others:** admin-added players, partner invites by email.
- **History:** old names linked to players (`player_aliases`), and old email
  addresses with who cleared them and how (`player_email_clears`). A deletion
  must cover these too.
- **Security log:** IP, user agent and device ID in `security_events`
  (`pin_attempts` until PIN removal PR 6, pin-auth-removal D-5). Rows from the
  PIN era keep them; new rows don't set a device ID.
- **On the device:** the sign-in session token (Supabase, `localStorage`), the greeting name cache, the sign-in return path, the merch
  last-checked time, the Playtomic check time and a perf flag; partner-invite
  "seen" flags in `sessionStorage`. Functional; no cookies.

**Processors and where they run**

- Supabase: database, auth, storage. Database in Zurich (owner).
- Resend: the sign-in emails (owner), invite emails and event reminder emails.
  Reminders go through the `send-tournament-reminders-batch` edge function,
  which isn't in this repo; check whether it still runs.
- Vercel: hosting (edge network), the link-preview functions in `fra1`
  (Frankfurt; moved from the US default `iad1` in #162), and cookieless Web
  Analytics for page views (signed-out funnel, and members' views as paths only).
- flagcdn.com: country flag images, so it receives visitor IPs (#160; flags
  self-hosted in #163).
- WhatsApp, Tikkie, Google Calendar and Instagram are links the user opens.

**What the page must cover** (GDPR Art. 13/14): controller and contact;
what's held and why; legal basis per purpose ⚖; recipients and processors;
transfers outside the EU ⚖ (Switzerland has an EU adequacy decision; the
providers are US companies); retention; the rights to access, correct,
delete, restrict, object and port; complaint to the Autoriteit
Persoonsgegevens; the source of data others entered; automated decisions
(matchmaking uses levels); age ⚖ (16 is the Dutch consent age). Analytics
without consent ⚖ (low-impact, no cookies).

**Owner choices so far:** plain English, short (a summary, then short
sections). Linked from the signup form, The Lobster way and a small footer on
the signed-out home and event pages. Public at `/privacy` (an exact public
path). Linking it from signup makes it sign-in-facing, so it can't merge
within 3 days of a tournament (see Constraints).

**Open before building**

1. Controller name and contact address (public in the repo).
2. Retention: past results after an account is deleted (keep anonymised or
   delete); how long the security log and the old-email history are kept.
3. The page can't say "only members see your profile" until #150 is live,
   or "delete your account yourself": there is no self-service deletion, so
   requests go to the admins.

## Findable: public site and blog (G11)

| #   | Task                 | What ships                                                                                                                                                                                                                                              |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G11 | Public site and blog | Crawlable pages on padelobsters.nl (home, how it works, FAQ, what's on, event pages for everyone, sitemap) and an admin-written blog. Planned in [`docs/public-site/`](../public-site/PLAN.md) (PS1–PS6, BL1–BL3). Replaces the signed-out `GuestHome`. |

### Site photos (G10a)

| #    | Task        | What ships                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G10a | Site photos | The public `site-images` bucket ([public-site C-6](../public-site/CONTRACTS.md), shared with the blog), and an admin screen (`/admin/site-photos`) with four fixed slots: group, action and two social photos. Each upload is resized in the browser to WebP at 800 and 1600 px, with EXIF and GPS dropped, and needs a description (alt text). Storage, upload and the admin screen only: showing the photos is separate. |

## Phase 2: activation and referral (later)

| #   | Task                | What ships                                                                                                                                                                                       |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G6  | First-event card    | A Home card for accounts that haven't played yet: the next open event, level fit, and "Register".                                                                                                |
| G8  | Bring a friend      | Generalise the team-events partner invite: register yourself plus a friend's email for any event, and the admin invites them.                                                                    |
| G9  | Re-sell freed spots | On a cancellation with no waitlist, prompt the admin (or player) to share "1 spot open". Waitlist promotion builds on the existing waitlist status (decisions in `docs/registration-capacity/`). |

## Phase 3: capacity (only once growth needs it)

First-timer spots per event, more events or courts, and intro sessions. These
are the owner's calls, made from fill speed and waitlist data (CASE-STUDY §3).

---

## Decisions (owner, 4 Nov 2026)

1. **Events list:** guests see upcoming events at `/events`, as well as
   single event pages.
2. **Level:** not shown on the public page for now.
3. **Instagram:** reuse the G2 preview image as a "Download image" action
   (G4). No separate story design.
4. **Full events:** offer "Join to get on the waitlist".
5. **Link previews (G2), 6 Nov:** Vercel functions on the Node.js runtime,
   not static pages built at deploy time.

## Log

- 4 Nov 2026: case study and plan drafted from production aggregates and a
  code read. Figures kept out of the repo. Added G5b (traffic funnel).
- 4 Nov 2026: review fixes: ship order, G1 data access and routing notes,
  level guidance, cached previews drop spot count.
- 4 Nov 2026: owner dropped G7 (new-event email). Focus is Phase 1, the
  shareable event page.
- 4 Nov 2026: owner answered the open questions (see Decisions).
- 4 Nov 2026: G1 built (guest events list, guest event page, join via the
  sign-in gate). Anon database access split out as its own project. Case
  study corrected: a WhatsApp share button already exists.
- 4 Nov 2026: G1 merged (#151). G5b deferred by the owner. G2 built (crawler
  previews and share image).
- 4 Nov 2026: G2 review fixes. Every Vercel deploy of #152 failed; logs not
  readable.
- 5 Nov 2026: owner prefers no Vercel edge functions. Direction: static
  previews at build time. Probe pushed but blocked by preview protection.
  Paused until the owner has Vercel access (see Resume here).
- 6 Nov 2026: owner has Vercel access and chose functions again, on Node.js.
  Build log read (edge runtime rejected `@vercel/og`). Moved to Node, fixed
  import extensions, pinned `@vercel/og` 0.11.1. Static design and probe
  dropped.
- 7 Nov 2026: G4 member share sheet built (in-app options, cleaner message),
  ahead of G3 and G5 at the owner's request.
- 7 Nov 2026: share placement audit. Share hidden once sign-ups close. Added
  G4b (more places to share). G5b back in scope for later, starting with a
  look at Vercel Web Analytics and Speed Insights.
- 7 Nov 2026: G4b built: full-width "Share with friends", share after
  registering (Info and You tabs), in the event header, and after creating an
  event (`addTournament` now returns the saved event). Signed-out page and
  Manage tab left for the owner to decide.
- 7 Nov 2026: removed the share sheet's direct WhatsApp (`wa.me`) option at
  the owner's request: emoji came through broken, and WhatsApp via the
  phone's share sheet works better.
- 7 Nov 2026: share on the signed-out event page (header icon). Manage tab
  "Fill the spots" dropped by the owner.
- 7 Nov 2026: G4b merged (#155).
- 7 Nov 2026: G3 built. Owner: sign-up must be on screen on landing for
  everyone (moved above the description), and fix the email link in this PR
  (`return_to` from RedirectTo). E2e for the signup → event paths.
- 7 Nov 2026: G3 review fixes: the link's `return_to` beats an older saved
  path, is URL-encoded in the template, and is read as a path only.
- 7 Nov 2026: G3 security pass on the redirects: return paths drop
  `?signin`/`email`, more unsafe-URL tests, notes in G3.
- 7 Nov 2026: return paths validated with the WHATWG URL parser
  (`safeAppPath`) instead of string checks; the invite return uses it too. No
  npm package fit: `@braintree/sanitize-url` blocks XSS schemes, not
  off-site redirects.
- 7 Nov 2026: G3 merged (#156). Owner pasted the email templates and added
  `https://padelobsters.nl/**` to the hosted redirect allow-list.
- 7 Nov 2026: G5 built as share placement (#157), then paused by the owner and
  closed unmerged: more than needed now, and UTM reporting is paid in Vercel
  Web Analytics. Next is G5b's tool comparison.
- 7 Nov 2026: G5b: Vercel Web Analytics on Hobby, signed-out funnel pages
  only (owner). Custom events and UTM are paid, so the funnel is page views
  plus Supabase counts. Speed Insights later.
- 7 Nov 2026: owner: research and create a privacy page (none exists yet).
- 7 Nov 2026: G5b merged (#159); owner enabled Web Analytics.
- 7 Nov 2026: privacy page researched (data inventory, processors, GDPR
  contents); parked as an open planning item until the controller and
  contact are chosen. Flag images from flagcdn.com split out as #160.
- 7 Nov 2026: Vercel functions (link previews) moved from `iad1` (US) to
  `fra1` (Frankfurt), the EU region nearest the Supabase database in Zurich
  (owner). Set in `vercel.json`.
- 7 Nov 2026: country flags self-hosted in `public/flags/` (64 SVGs from
  `country-flag-icons`, MIT), replacing flagcdn.com (#160, owner).
- 7 Nov 2026: owner deferred the G4 leftovers (announcement text, "Download
  image").
- 7 Nov 2026: anon lockdown (#150) built: guests read only the guest-page
  columns; signed-out Home, signup's name check and the WhatsApp link moved
  off member tables. #102 next.
- 7 Nov 2026: #164 merged and pushed; production verified. #102 (grant
  defaults and table grants check) opened.
- 7 Nov 2026: #165 merged and pushed; `db:grants:prod` shows no drift.
  #150, #102 and #160 closed.
