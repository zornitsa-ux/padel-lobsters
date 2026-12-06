import { loadAppShell } from './_lib/appShell.js'
import { loadEventPageRenderer } from './_lib/eventPageBundle.js'
import { supabaseEnv } from './_lib/env.js'
import {
  lookupPublicEvent,
  renderEventDocument,
  renderMissingPage,
  type EventLookup,
} from './_lib/eventPage.js'
import { imageUrlFor, isEventId, previewHeadTags, previewText } from './_lib/eventPreview.js'
import type { PublicEvent } from '../src/features/events/public/publicEventHelpers.js'
import { SITE_URL } from '../siteMeta.js'
import { isOpenToJoin } from '../src/features/events/public/publicEventHelpers.js'
import { eventJsonLd } from '../src/site/eventJsonLd.js'

// Event times are Amsterdam clock times; read them as the visitor's browser does.
process.env.TZ = 'Europe/Amsterdam'

// Spots and the sign-up state are on the page, so it is never served much older
// than five minutes (public-site D-8).
const CACHED = 'public, max-age=0, s-maxage=300, stale-while-revalidate=60'

const page = ({ html, cache = CACHED }: { html: string; cache?: string }): Response =>
  new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache },
  })

function renderFound({
  shell,
  event,
  origin,
}: {
  shell: string
  event: PublicEvent
  origin: string
}): { html: string; cache?: string } {
  const now = new Date()
  const path = `/events/${event.id}/info`
  const imageUrl = imageUrlFor({ origin, event })
  const jsonLd = eventJsonLd({ event, imageUrl, now })
  const head = [
    previewHeadTags({
      ...previewText({ event, closed: !isOpenToJoin({ event, now }) }),
      pageUrl: `${origin}${path}`,
      imageUrl,
    }),
    `<link rel="canonical" href="${SITE_URL}${path}" />`,
    jsonLd
      ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
  // Without the bundle the page still carries its tags, and the app draws the
  // card. That page isn't cached, so the next instance can serve the whole one.
  const render = loadEventPageRenderer()
  const html = renderEventDocument({ shell, head, body: render?.({ event, now }) ?? '' })
  if (!html) throw new Error('unexpected app shell')
  return render ? { html } : { html, cache: 'no-store' }
}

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

  try {
    return page(renderFound({ shell, event: lookup.event, origin: url.origin }))
  } catch (error) {
    // One event's page failing mustn't keep anyone out of the app.
    console.error('event-preview: render failed', error)
    return page({ html: shell, cache: 'no-store' })
  }
}

export default { fetch: handler }
