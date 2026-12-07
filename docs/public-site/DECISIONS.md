# Public site and blog: decisions

Product decisions by the owner on 6 Dec 2026 (growth G11). This file records
them and how the code carries them out.

- **D-1. The site lives in the app's project, on padelobsters.nl** (owner). No
  separate static site and no subdomain: moving the app would sign everyone
  out and break every shared `/events/…` link, and a subdomain ranks apart
  from the main domain. The app keeps all its paths.
- **D-2. Site pages are plain server HTML without the app bundle.** Home, how
  it works, FAQ, about us, the events calendar and the blog are rendered to HTML at build time
  (fixed pages) or by a function (pages built from data). Links between them
  are ordinary page loads. Crawlers get the full text without running
  JavaScript, and the pages stay small and fast.
- **D-3. Pages the app also owns are HTML first, then the app takes over.**
  `/events/:id/info` is shared in WhatsApp and opened by members and
  strangers alike. A function serves the event's HTML (content, link preview
  tags, structured data) together with the app shell, to every visitor; the
  app then mounts as today. This replaces the crawler-only rewrite from G2,
  so nothing is served only to bots.
- **D-4. One set of components.** Site pages are pure React components in
  `src/site/` (props in, markup out: no data fetching, no browser APIs),
  rendered with `renderToString` on the server. Where the app shows the same
  thing to guests (the public event card), it uses the same component, so
  the HTML and what the app renders after it say the same thing.
- **D-5. The server never knows who is signed in.** Sessions live in
  localStorage, so every server page is the signed-out page and safe to cache.
  `/` sends members on to `/home` with a small script in `<head>`, before
  anything is drawn (owner: members land in the app as today).
- **D-6. No member data on public pages.** No names, photos of named players,
  results or IDs. Past events show date, venue, format, player count and an
  event photo only. Recaps that name people are blog posts, written with
  consent. The WhatsApp group link stays out of the HTML (owner, #150:
  crawlers shouldn't find it); the site links to the app's join flow and the
  contact address.
- **D-6a. About us is a short text about the group, written by the owner.**
  No individual bios (owner, 6 Dec: replaces a bio and flag per organizer).
  If the organizers are named, it is on About us only, each with their
  country's flag. The page is built and linked once the text is in
  `src/site/copy.ts`. The footer gives the contact address, not names.
  Members stay unnamed.
- **D-7. English only** (owner).
- **D-8. Server pages are cached at the edge for 5 minutes**
  (`s-maxage=300, stale-while-revalidate`). A published or edited post, or a
  new event, shows within minutes, with no redeploy. A failed database read
  is never cached.
- **D-9. Structured data: `SportsEvent` on event pages, `BlogPosting` on
  posts, `Organization` on home.** No FAQ markup: Google shows FAQ results
  only for a few authoritative sites.
- **D-10. Blog drafts live in the database, never the repo** (the repo is
  public). Any admin can draft, publish, edit and unpublish (owner). The
  editor is inside the app's admin area (owner).
- **D-11. Editing a published post changes the live post on save.** No
  second draft copy of a published post. One admin edits at a time: a save
  over someone else's newer save is refused, not merged.
- **D-12. A post's slug is fixed once it's published.** Changing it would
  break links already shared and indexed.
- **D-13. Markdown without raw HTML.** Posts are Markdown (with tables and
  links), rendered by `react-markdown` without `rehype-raw`, so a post can't
  carry a script even if an admin account is misused.
- **D-14. Images are public files with unguessable names.** Post images go to
  a public storage bucket under the post's id and a random name. An image in
  an unpublished draft is reachable only by someone who has its URL.
- **D-15. Home stays a built page and loads its next event.** A script on
  Home fetches the block from `api/site` (cached like any server page) and
  shows it under the intro. With no upcoming event, or a failed fetch, Home
  looks as it was built. Home never waits on the database or a function, so
  it can't go down with them; crawlers find events on `/calendar` and the
  event pages. The site's "Events" links go to `/calendar`. Home's latest
  post (BL3) loads the same way.
