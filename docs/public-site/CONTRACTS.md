# Public site and blog: contracts

Interfaces for [`DESIGN.md`](./DESIGN.md). RPCs follow the house style:
`security definer`, `search_path` pinned, `statement_timeout`, a status
string in the result for expected refusals, and `raise` only for misuse.
Grants go in the grants files in the same PR.

## C-1. Routes (`vercel.json`)

In this order, after the filesystem (static pages, `robots.txt`, assets):

| Source                    | Destination                          |
| ------------------------- | ------------------------------------ |
| `/events/:id/:tab(info)?` | `/api/event-preview?id=:id&tab=:tab` |
| `/calendar`               | `/api/site?page=calendar`            |
| `/blog`                   | `/api/site?page=blog`                |
| `/blog/rss.xml`           | `/api/site?page=rss`                 |
| `/blog/:slug`             | `/api/site?page=post&slug=:slug`     |
| `/sitemap.xml`            | `/api/site?page=sitemap`             |
| `/((?!api/).*)`           | `/app.html`                          |

`/calendar/` redirects to `/calendar` (a source matches its path exactly, and
the app has no such page).

The event rule loses its `has` (user agent) and `missing` (`app`) conditions
(D-3). `api/_tests/vercelRoutes.test.ts` covers each row, and that app paths
(`/home`, `/events`, `/events/:id/schedule`, `/account`) still reach
`/app.html`.

## C-2. Public reads

Release 1 needs no new database access:

- events: `tournaments` with `PUBLIC_EVENT_COLUMNS` (anon column grant, all
  rows), upcoming and past;
- player count: `public_tournament_registration_counts`;
- the calendar reads the 100 newest events and splits them with the app's
  own rules (`src/site/calendarEvents.ts`), so the site and the app agree;
- upcoming list: status `upcoming` or `active` and not finished, soonest
  first. A running event is upcoming;
- past list: finished events (at the scheduled end, or once ratings are
  applied: event-system EV-D1), newest first, at most 24. `status` alone
  doesn't say an event is over: a King of the Court keeps `upcoming`;
- Home's next event: `/api/site?page=next-event` answers with the first
  upcoming event as an HTML block, or nothing (D-15);
- Home's photo wall: `/api/site?page=photo-wall` reads `settings.site_photos`
  (C-6) and answers with the filled slots as an HTML block, or nothing.

Release 2 adds `public_posts` (C-4). Functions use the public key only
(`api/_lib/env.ts`), never the service role.

## C-3. Site build output

- `dist/app.html`: the app shell (was `dist/index.html`).
- `dist/index.html`, `dist/how-it-works/index.html`, `dist/faq/index.html`,
  `dist/about/index.html`: rendered pages. Vercel serves each folder's
  `index.html` at the folder's path, before the rewrites.
- The event page function needs the app shell. It reads `dist/app.html`,
  shipped with the function by `functions.includeFiles` in `vercel.json`, once
  per instance (`api/_lib/appShell.ts`). If the file isn't there it fetches
  `${origin}/app.html` instead. With neither, it answers 503.
- `dist-fn/eventPage.cjs`: the event page's components as one bundle
  (`scripts/build-function-pages.mjs`), shipped with the function the same way
  and loaded by `api/_lib/eventPageBundle.ts`. Without it the page keeps its
  tags and the app draws the card.
- `dist-fn/site.cjs`: the calendar's and Home's blocks' components
  (`src/site/serverPages.ts`), built and loaded the same
  way (`api/_lib/siteBundle.ts`), with `dist-fn/site.json`, the stylesheet
  URLs the site pages share, written by `scripts/build-site.mjs`. Without
  them `/calendar` redirects to the app's `/events`.
- Functions import plain `.ts` from `src/`, naming each import with `.js`, and
  never reach a `.tsx` file: Vercel's file tracer finds `x.ts` behind `./x.js`
  but not `x.tsx`, so the file isn't deployed and the function fails to load
  (`api/_tests/esmImports.test.ts`). Components reach a function as a bundle.

## C-4. Table `posts`

| Column         | Type             | Notes                                                                              |
| -------------- | ---------------- | ---------------------------------------------------------------------------------- |
| `id`           | uuid pk          | `gen_random_uuid()`                                                                |
| `slug`         | text unique null | `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 80; null until a draft has one; fixed once published |
| `title`        | text             | ≤ 120                                                                              |
| `description`  | text             | ≤ 200, used for search results and link previews                                   |
| `body`         | text             | Markdown, ≤ 100,000                                                                |
| `cover_path`   | text null        | storage path in `site-images`: `posts/<this post's id>/<uuid>.webp` (C-6)          |
| `cover_alt`    | text null        | ≤ 200; a published post with a cover needs one                                     |
| `status`       | text             | `draft` or `published`                                                             |
| `published_at` | timestamptz null | set on first publish, kept on unpublish and republish                              |
| `created_by`   | uuid             | `players.id`                                                                       |
| `updated_by`   | uuid             | `players.id`                                                                       |
| `created_at`   | timestamptz      |                                                                                    |
| `updated_at`   | timestamptz      | the version a save starts from (D-11); moves on every write                        |

A draft can be half-written: no slug yet, empty title, description or body, a
cover without its description. A published post can't: it has a slug, a
title, a description, a body and, with a cover, the cover's description
(whitespace alone counts as empty). The table's constraints hold both the
limits and this rule, and the RPCs report a broken one as `invalid` or
`incomplete` (C-5).

RLS on with no policy, and no direct grants to `anon` or `authenticated`.
Admins read through `admin_list_posts` and `admin_get_post`.

`public.public_posts` (view, `security_invoker = false`, owned by postgres):
`slug, title, description, body, cover_path, cover_alt, published_at,
updated_at` where `status = 'published' and published_at <= now()`. Granted
to `anon` and `authenticated`. Database test: drafts never appear, and no
other column is readable.

## C-5. RPCs (admin only, `private.caller_is_admin()`)

- `admin_list_posts() returns table(id, slug, title, status, published_at, updated_at)`,
  last changed first.
- `admin_get_post(input_id uuid) returns setof posts`: one row, or none when
  there is no such post (`.maybeSingle()`).
- `admin_save_post(input_id uuid null, input_expected_updated_at timestamptz null, input_title, input_slug, input_description, input_body, input_cover_path, input_cover_alt) returns jsonb`
  → `{status: 'saved', id, updated_at}`, or `stale`, `slug_taken`,
  `slug_locked` (the slug changed after `published_at` was set, even if the post is now unpublished; D-12),
  `invalid` (a limit, the slug's shape, or a cover path that isn't under this post's id),
  `incomplete` (the post is published and the save would empty something a published post needs, C-4).
  A null id creates a draft, which can't have a cover yet (C-6: it has no id to upload under).
  Every argument defaults to null, so a caller leaves out what it has none of.
  Title, slug, description, cover path and cover description are trimmed of all whitespace; an empty slug, cover path
  or cover description is stored as null.
- `admin_publish_post(input_id, input_expected_updated_at) returns jsonb`
  → `{status: 'published', updated_at}`, or `stale`, `incomplete` (title,
  slug, description or body empty, or a cover without its description).
  Publishing a post that is already published changes nothing and returns
  its current `updated_at`.
- `admin_unpublish_post(input_id, input_expected_updated_at) returns jsonb`
  → `{status: 'unpublished', updated_at}`, or `stale`. The editor carries
  the returned `updated_at` into its next save. Unpublishing a draft changes
  nothing and returns its current `updated_at`.
- `admin_delete_post(input_id) returns jsonb` → `deleted` for a draft, including an
  unpublished one (`status = 'draft'`); `published` for a live post, which is
  not deleted: it has to be unpublished first. Its images are left in storage.

Every write returns `{status: 'not_found'}` when the post is gone (deleted by
another admin while the editor was open). `stale` means
`input_expected_updated_at` isn't the post's `updated_at`: pass the value back
exactly as it was returned, microseconds included.

Non-admins get `raise` (`42501`, misuse); signed-out callers can't execute the
functions at all. Database tests cover each status (`supabase/tests/posts.sql`).

## C-6. Storage bucket `site-images`

Public read, admin write (insert, delete) by policy on `storage.objects`,
plus admin select, which Storage needs for its own uploads and deletes. No
update: a file is never overwritten. Made by G10a
(`20261211120000_site_images.sql`); BL1 reuses it unchanged.

Paths: `posts/<post id>/<uuid>.webp`, and for G10a's site photos
`site/<slot>/<uuid>-800.webp` and `site/<slot>/<uuid>-1600.webp` (the longest
side in px). Every upload gets a new uuid, so a cached copy of a replaced
photo is never served and files can be cached for a year.

WebP only, ≤ 2 MB, enforced by the bucket and resized in the browser with
`resizeToWebp` (`src/lib/processImage.ts`), which also drops EXIF and GPS.
A new post is saved as a draft before its first upload, so it has an id.
Whoever uploads sets the cache header on the upload (`cacheControl`, a year
for these never-reused names): Storage's default is one hour.

**Site photo slots.** `settings.site_photos` (jsonb, readable signed out)
holds one entry per filled slot:
`{ "<slot>": { small, large, alt, width, height } }`. `small` and `large` are
paths in the bucket; `width` and `height` are the large file's. Slots:
`group`, `action`, `social-1`, `social-2` (`src/features/site-photos/sitePhotos.ts`).
An empty slot has no entry, and a page shows nothing in its place.
The `-800` and `-1600` in a file name are the longest side asked for, and a
photo is never scaled up, so a smaller original keeps its own size under
both names. A page writing `srcset` takes the large width from the stored
`width` and derives the small one (`min(800, longest side)`, same shape),
never from the names.
Admins write a slot through `set_site_photo(input_slot, input_photo)` (null
empties it; returns the entry it replaced) and `set_site_photo_alt(input_slot,
input_alt)`: one statement each, so two saves can't overwrite each other.

## C-7. Saved-session test

`src/lib/storedSession.ts` exports the key pattern. The build inlines the
same pattern into two `<head>` scripts, so they can't drift:

- on `/`: a saved session, or sign-in tokens in the URL, send the visitor on
  to `/home` (with the query and hash);
- on server pages the app mounts over (event pages): a saved session adds
  `member` to `<html>`, and CSS hides the server-drawn content
  (`html.member #site-ssr { display: none }`), so a member never sees the
  guest card or its "Join to play" before the app draws their view.

The app sends a guest on `/home` to `/` only when no saved session exists
(`hasStoredSession` false). A stale key therefore stays on `/home` and gets
the sign-in form, which can't loop with the `/` script. Unit tests run the
inlined scripts against `hasStoredSession` on the same storage.

## C-8. Structured data (JSON-LD)

- **Home:** `Organization` (name, url, logo, `sameAs` Instagram, `areaServed`
  Amsterdam).
- **Event page:** `SportsEvent`: `name`, `startDate` (Amsterdam offset),
  `endDate` (start plus `duration`), `eventStatus`,
  `eventAttendanceMode` offline, `location` (Place, venue name and address),
  `organizer` (Organization), `offers` (price in EUR, `availability`
  InStock / SoldOut from spots, `url` the event page), `image` (the G2
  image). Past events keep their markup; Google drops them by date.
- **Post:** `BlogPosting`: `headline`, `description`, `datePublished`,
  `dateModified`, `image`, `author` and `publisher` (Organization),
  `mainEntityOfPage`.

Each is checked by a unit test against a fixture and once by hand in
Google's Rich Results Test before release.

## C-9. Sitemap and robots

- `sitemap.xml`: `/`, `/how-it-works`, `/faq`, `/about` (once it is built,
  D-6a), `/calendar`, `/blog`, every
  event's `/events/:id/info` from the last 12 months and upcoming, and every
  published post. `/blog` and the posts join it in BL3, each post with its
  `lastmod`. Pages and events carry no `lastmod`: the public event columns
  have no change date, and a guessed one teaches crawlers to ignore it. A
  failed read answers 503, so crawlers keep the sitemap they last read.
- `robots.txt` (static, `public/`): `Allow: /`; `Disallow:` every app-only
  path: `/api/`, `/home`, `/account`, `/admin`, `/community`, `/merch`,
  `/history`, `/league`, `/transfer`, `/settings`, `/auth`, `/m`,
  `/finish-account`, `/team-invites`, `/levelling`, `/lobster-way`, and the
  event tabs (`Disallow: /events/*/` with `Allow: /events/*/info`; the
  longer rule wins). `Sitemap: https://padelobsters.nl/sitemap.xml`. A test
  checks the list against the router's top-level paths.
