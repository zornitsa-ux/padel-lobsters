import { supabaseEnv } from './_lib/env.js'
import { readPublicEvents } from './_lib/publicEvents.js'
import { loadSitePages, type SitePages } from './_lib/siteBundle.js'
import { renderSitemap } from '../src/site/sitemap.js'
import type { PublicEvent } from '../src/features/events/public/publicEventHelpers.js'

// Event times are Amsterdam clock times; read them as the visitor's browser does.
process.env.TZ = 'Europe/Amsterdam'

// Server pages are never served much older than five minutes (public-site D-8).
const CACHED = 'public, max-age=0, s-maxage=300, stale-while-revalidate=60'
const NOT_CACHED = 'no-store'

const html = ({
  body,
  cache,
  status = 200,
}: {
  body: string
  cache: string
  status?: number
}): Response =>
  new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': cache },
  })

// The app's own events list, which works without this function.
const toApp = ({ origin }: { origin: string }): Response =>
  new Response(null, {
    status: 302,
    headers: { location: `${origin}/events`, 'cache-control': NOT_CACHED },
  })

interface PageArgs {
  /** The pages bundle, loaded only by the pages drawn from it. */
  loadSite: () => SitePages | null
  events: PublicEvent[] | null
  origin: string
}

// A failed read is shown as an error (503), so it is neither cached nor indexed
// as the calendar.
function calendar({ loadSite, events, origin }: PageArgs): Response {
  const site = loadSite()
  if (!site) return toApp({ origin })
  const body = site.renderCalendarPage({ events, now: new Date(), stylesheets: site.stylesheets })
  return events ? html({ body, cache: CACHED }) : html({ body, cache: NOT_CACHED, status: 503 })
}

// An empty answer leaves Home as it was built.
function nextEvent({ loadSite, events }: PageArgs): Response {
  const site = events && loadSite()
  if (!site || !events) return html({ body: '', cache: NOT_CACHED })
  return html({ body: site.renderNextEvent({ events, now: new Date() }), cache: CACHED })
}

// Search engines keep the last sitemap they read when this one fails (503).
const NO_SITEMAP = (): Response =>
  new Response('', { status: 503, headers: { 'cache-control': NOT_CACHED } })

function sitemap({ events }: PageArgs): Response {
  if (!events) return NO_SITEMAP()
  return new Response(renderSitemap({ events, now: new Date() }), {
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': CACHED },
  })
}

// What a page answers when building it throws.
const FAILED: Record<string, (args: { origin: string }) => Response> = {
  calendar: toApp,
  sitemap: NO_SITEMAP,
}

const PAGES: Record<string, (args: PageArgs) => Response> = {
  calendar,
  'next-event': nextEvent,
  sitemap,
}

// The site's server-built pages, one function for all of them (public-site
// DESIGN § How a request is served; routes in vercel.json).
async function handler(request: Request): Promise<Response> {
  const { origin, searchParams } = new URL(request.url)
  const page = searchParams.get('page') ?? ''
  if (!Object.hasOwn(PAGES, page)) return new Response('Not found', { status: 404 })
  try {
    const events = await readPublicEvents(supabaseEnv())
    return PAGES[page]({ loadSite: loadSitePages, events, origin })
  } catch (error) {
    console.error(`site: ${page} failed`, error)
    return FAILED[page]?.({ origin }) ?? html({ body: '', cache: NOT_CACHED })
  }
}

export default { fetch: handler }
