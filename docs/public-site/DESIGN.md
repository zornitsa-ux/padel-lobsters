# Public site and blog: design

Choices in [`DECISIONS.md`](./DECISIONS.md), interfaces in
[`CONTRACTS.md`](./CONTRACTS.md), tasks in [`PLAN.md`](./PLAN.md).

## The problem

padelobsters.nl is a single-page app. Without JavaScript a crawler gets the
title "Padel Lobsters" and one description line, `robots.txt` and
`sitemap.xml` return the app page, and nothing says who we are. Google runs
JavaScript later and less reliably; other crawlers don't run it.

## Pages

| Path               | What it is                                           | Built    | App bundle |
| ------------------ | ---------------------------------------------------- | -------- | ---------- |
| `/`                | Home: who we are, the next event, how to join        | build    | no         |
| `/how-it-works`    | Levels, formats, what a first event is like, joining | build    | no         |
| `/faq`             | Common questions, contact address                    | build    | no         |
| `/about`           | About us: a short text about the group (D-6a)        | build    | no         |
| `/calendar`        | Upcoming events, then past events (no names)         | function | no         |
| `/events/:id/info` | One event: facts, spots, "Join to play"              | function | yes (D-3)  |
| `/blog`            | Post list, newest first                              | function | no         |
| `/blog/:slug`      | One post                                             | function | no         |
| `/blog/rss.xml`    | RSS feed of published posts                          | function | n/a        |
| `/sitemap.xml`     | Site pages, event pages, published posts             | function | n/a        |
| `/robots.txt`      | Allow all; disallow app-only paths and `/api/`       | static   | n/a        |

`/events` (the app's upcoming list) and `/home` stay app pages. Guests with no
saved session who open `/home` are sent to `/`, which replaces `GuestHome`
(G10c folds in; C-7).

## How a request is served

Vercel checks the filesystem before `vercel.json` rewrites.

1. **Build** (`npm run build`): Vite builds the app as today. Then
   `scripts/build-site.ts`:
   - moves the app shell from `dist/index.html` to `dist/app.html` (the
     catch-all rewrite now points there), so `/` can be a real page;
   - renders the fixed pages with the server entry (`src/site/server.tsx`,
     built with `vite build --ssr`) and writes `dist/index.html`,
     `dist/how-it-works/index.html`, `dist/faq/index.html`,
     `dist/about/index.html`;
   - writes the site's asset list (stylesheet URL) where the functions read
     it (C-3).
2. **Functions** (`api/site.tsx`, one function for all server-built pages,
   routed by rewrites): read published data with the public key (C-2), render
   the page with the same components, and return it with D-8's cache header.
   A failed read returns the page without that data and `no-store`; for an
   event page that is the plain app shell, so the app still works.
3. **App paths** (everything else) rewrite to `/app.html` as before.

### Members on `/`

`dist/index.html` carries a script in `<head>`: if localStorage holds a saved
session (the same test as `hasStoredSession`, from one shared source), or the
URL carries sign-in tokens, it calls `location.replace('/home')` before the
page paints (C-7). A member who
taps "Padel Lobsters" on their home screen loses one fast redirect.

### Event pages for everyone

`api/event-preview` becomes the event page. It serves the app shell with the
event's content inside `#root`, the link preview tags (G2's, unchanged), a
canonical URL (`/events/:id/info`) and `SportsEvent` data. The app mounts
over it with `createRoot` as now, so members see their tabs and guests see
the same card the server drew (D-4). A member's browser hides the server card
before it paints (C-7), so members never see a guest "Join to play". The user-agent condition in
`vercel.json` goes; `?app=1` and the `location.replace` script go with it.

## Look

Site pages use the app's stylesheet and design tokens (one CSS file, already
cached for members), a site header (logo, Home, Events, How it works, About us,
Blog, "Sign in" or "Open the app") and a footer (contact address, FAQ, Instagram).
Photos: the group photos with consent, served from the G10a bucket.
Home's photo wall sits under the intro: the `group` photo full width, with
`action`, `social-1` and `social-2` in a row beneath it. An empty slot leaves
no gap, a photo on its own is shown full width, and with no photos there is
no wall. It loads as a block, like the next event (D-15). The copy is signed off by the owner and lives in
`src/site/copy.ts`; drafts are kept outside the repo.

## Analytics

Vercel Web Analytics on site pages through its plain script tag. The G5b
funnel gains the site paths (`/`, `/how-it-works`, `/faq`, `/about`, `/calendar`,
`/blog`, `/blog/*`). Query strings are dropped as before. Members' views on
site pages are not split out: the site has no member state.

## The blog

### Data

A `posts` table (C-4). Signed-out visitors and members read published posts
through `public_posts` (published, `published_at <= now()`, public columns
only). Admins read and write everything through RPCs (C-5).

### Editor (admin area)

- **List:** drafts first, then published, with each one's last edit.
- **Edit:** title; slug (filled from the title, editable until first
  publish, D-12); search description (with a count, aiming at 150
  characters); cover image with alt text; body in Markdown with Write and
  Preview tabs. Preview uses the site's `BlogPost` component, so it looks
  like the live page.
- **Images:** "Add image" (which first saves a new post as a draft) picks a file, resizes it in the browser to WebP
  (longest side 1600 px, `resizeToWebp`, the G10a helper), uploads it (C-6) and inserts
  `![alt](url)` at the cursor. Alt text is asked for at insert.
- **Saving:** autosave of drafts a few seconds after typing stops, and on
  leaving. Every save sends the version it started from; a newer save by
  someone else is refused with "Someone else saved this post. Reload to see
  their changes." (D-11).
- **Publish:** checks title, slug, description and body are present, then
  publishes. Published posts show "Update" (live on save) and "Unpublish".
- **Preview link:** `/account/admin/blog/:id/preview` (admins only), to read
  a draft on a phone before publishing.

The editor and `react-markdown` are a lazy chunk loaded only in the admin
area; members' bundle doesn't change.

### Pages

`/blog` lists posts (title, description, date, cover). `/blog/:slug` shows
the post with `BlogPosting` data, a canonical URL, the cover as the link
preview image, and a footer pointing to upcoming events and how to join. An
unknown or unpublished slug returns 404 with links back. Byline: "Padel
Lobsters" for now (open question in PLAN).

## What it doesn't do

- No Dutch pages (D-7).
- No comments, tags or search on the blog. One or two posts a month don't
  need them.
- No member-only or personalised content on site pages (D-5).
- No resource library (drills, tools). It's still an idea.
