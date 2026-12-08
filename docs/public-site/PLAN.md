# Public site and blog: plan

Status is tracked outside the repo; this plan holds the work breakdown and how
to do it. Design in [`DESIGN.md`](./DESIGN.md), interfaces in
[`CONTRACTS.md`](./CONTRACTS.md), choices in [`DECISIONS.md`](./DECISIONS.md).
Growth task G11 ([`../growth/PLAN.md`](../growth/PLAN.md)).

**Goal.** Players in Amsterdam who search for padel find us, and a stranger
who lands on any page sees who we are, what's coming up and how to join. The owner
and the other admins can write blog posts that search engines index.

**Constraints**

- **Copy** is signed off by the owner and written into `src/site/copy.ts`,
  not into these docs.
- **No member data on public pages** (D-6). No player names, emails or ids in
  tests, fixtures or PRs.
- **Photos:** only those cleared for the site, from the bucket, never from the
  repo.
- Releases: `npm run release` from `main` after merge.
- One task = one branch off `main`.

---

## Tasks

### Release 1: public pages

| #   | Task                        | What ships                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PS0 | Plan                        | These docs. No code.                                                                                                                                                                                                                                                                                                                                 |
| PS1 | Site foundation             | `src/site/` layout (header, footer), `scripts/build-site.ts`, app shell moved to `app.html`, `vercel.json` (C-1), the saved-session script on `/` (C-7), `robots.txt` (C-9), Vercel Analytics on site pages, and a first Home with signed-off copy. Starts with a spike that confirms filesystem-before-rewrite and settles C-3 on a Vercel preview. |
| PS2 | Event pages for all         | `api/event-preview` serves the event's HTML with the app shell to everyone (D-3): content, preview tags, canonical, `SportsEvent` (C-8). The public event card moves to `src/site/` and the app's guest view uses it (D-4). The crawler-only rule and `?app=1` go.                                                                                   |
| PS3 | How it works, FAQ, About us | The fixed pages: how it works, FAQ, and About us (a short text about the group by the owner, D-6a; built and linked once the text is in). `Organization` on Home.                                                                                                                                                                                    |
| PS4 | Events calendar             | `/calendar` from `api/site`: upcoming events, then past ones (C-2), each linking to its event page. How Home shows the next event is settled here (PS4 notes).                                                                                                                                                                                       |
| PS5 | Sitemap, Search Console     | `sitemap.xml` (C-9). After merge (owner): verify the domain in Google Search Console (a DNS TXT record at TransIP) and submit the sitemap.                                                                                                                                                                                                           |
| PS6 | App tie-in                  | Guests on `/home` go to `/` (`GuestHome` retired). "Sign in" on the site opens the app's sign-in (`/home?signin=1`). Members' Account gets an "About us" link. `/home` stays in the G5b funnel paths.                                                                                                                                                |
| PS7 | Home photo wall             | Home shows the G10a site photos (C-6) under the intro: a block from `api/site`, loaded like the next event (D-15). `srcset` from the stored sizes; a photo that fails to load is taken out.                                                                                                                                                          |

Order: PS1 → PS2 → PS3 → PS4 → PS5 → PS6. PS2 reaches the most people:
event links are what's shared today. PS5 can go any time after PS2;
PS7 needs only PS4 and the G10a bucket.

### Release 2: blog

| #   | Task       | What ships                                                                                                                                                                                                                      |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BL1 | Posts data | Migration: `posts`, `public_posts` (C-4), the RPCs (C-5), the `site-images` bucket and policies (C-6, made by G10a: reused as is, no bucket migration here). Database tests for every status and for drafts never being public. |
| BL2 | Editor     | The admin area's blog list, editor, image upload, autosave, publish, update, unpublish, delete, and preview link (DESIGN § Editor). Lazy chunk. Unit tests for slug and limits; one e2e: draft, preview, publish.               |
| BL3 | Blog pages | `/blog`, `/blog/:slug`, `/blog/rss.xml` from `api/site`, `BlogPosting` (C-8), posts in the sitemap, Home's latest post (the same way Home shows the next event, decided in PS4). Members' Account gets a "Blog" link.           |

Order: BL1 → BL2 → BL3. The owner can draft posts as soon as BL2 is out;
nothing is public until BL3.

---

## Notes

### PS1 notes

- **Spike first, on a Vercel preview:** confirm that `/` is served from
  `dist/index.html` before the rewrites, that `/app.html` serves app paths
  including deep links and refreshes, and which way the functions get the
  stylesheet URL (C-3). Record the result in CONTRACTS.
- **Dev server:** `npm run dev` stays the app. `npm run site:preview` builds
  and serves `dist` with the functions (`vercel dev`, or a small preview
  server if that's simpler), for checking site pages locally.
- **Lighthouse:** `lighthouserc.json` gains `/` and `/how-it-works`; SEO and
  accessibility scores at 100.

### PS2 notes

- The page's cached HTML has no spot count that matters: the app mounts and
  reads live counts. `SportsEvent.offers.availability` may be up to 5
  minutes old.
- On a failed read, serve the plain app shell (`no-store`): the page works as
  today.
- Keep G2's tests; add: the member script hides the server card (unit), and
  a member on a phone never sees the guest card (manual check).

### PS4 notes

- Home is built at deploy time, so it can't list live events: it loads the
  next event as a block from `api/site` (D-15). BL3's latest post does the
  same.
- No photos on past events until the G10a bucket exists.

### Open (owner)

1. The contact address (name, and mailbox or alias). Needed by PS3.
2. Blog byline: "Padel Lobsters", or the author's first name (an admin's
   name on a public page, D-6).
3. The first posts, to have two ready when BL3 ships.
