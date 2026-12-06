import { loadAppShell } from './_lib/appShell.js'
import { supabaseEnv } from './_lib/env.js'
import {
  lookupPublicEvent,
  renderEventDocument,
  renderMissingPage,
  type EventLookup,
} from './_lib/eventPage.js'
import {
  imageUrlFor,
  isEventId,
  previewHeadTags,
  previewText,
  todayInAmsterdam,
} from './_lib/eventPreview.js'
import { SITE_URL } from '../siteMeta.js'
import { renderEventPage } from '../src/site/EventPage.js'
import { eventJsonLd } from '../src/site/eventJsonLd.js'

// Event times are Amsterdam clock times; read them as the visitor's browser does.
process.env.TZ = 'Europe/Amsterdam'

const CACHED = 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600'

const page = ({ html, cache = CACHED }: { html: string; cache?: string }): Response =>
  new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache },
  })

// The event page for everyone on /events/:id and /events/:id/info (see
// vercel.json): the event's content, link preview tags and structured data
// inside the app shell, which then mounts over it (public-site D-3).
async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const id = url.searchParams.get('id')
  const [shell, lookup] = await Promise.all([
    loadAppShell({ origin: url.origin }),
    isEventId(id)
      ? lookupPublicEvent({ ...supabaseEnv(), id })
      : Promise.resolve<EventLookup>({ status: 'missing' }),
  ])
  if (!shell) {
    console.error('event-preview: no app shell')
    return new Response('Padel Lobsters is unavailable right now. Reload to try again.', {
      status: 503,
      headers: { 'cache-control': 'no-store' },
    })
  }
  if (lookup.status === 'failed') {
    // The plain app, uncached: it works as before, and the next visit gets the page.
    console.warn('event-preview: event lookup failed')
    return page({ html: shell, cache: 'no-store' })
  }
  if (lookup.status === 'missing') return page({ html: renderMissingPage({ shell }) })

  const { event } = lookup
  const now = new Date()
  const path = `/events/${event.id}/info`
  const imageUrl = imageUrlFor({ origin: url.origin, event })
  const jsonLd = eventJsonLd({ event, imageUrl, now })
  const head = [
    previewHeadTags({
      ...previewText({ event, today: todayInAmsterdam(now) }),
      pageUrl: `${url.origin}${path}`,
      imageUrl,
    }),
    `<link rel="canonical" href="${SITE_URL}${path}" />`,
    jsonLd
      ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
  const html = renderEventDocument({ shell, head, body: renderEventPage({ event, now }) })
  if (!html) console.error('event-preview: unexpected app shell')
  return page({ html: html ?? shell })
}

export default { fetch: handler }
