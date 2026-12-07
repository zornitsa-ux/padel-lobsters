import { SITE_URL } from '../../siteMeta.js'
import type { PublicEvent } from '../features/events/public/publicEventHelpers.js'

/** Every site page that isn't an event page. A test checks it against the built pages. */
export const SITE_PATHS = ['/', '/how-it-works', '/faq', '/about', '/calendar'] as const

// `YYYY-MM-DD` a year before `now`, on the server's clock (Amsterdam in api/site).
const yearAgo = ({ now }: { now: Date }): string => {
  const cutoff = new Date(now)
  cutoff.setFullYear(cutoff.getFullYear() - 1)
  return cutoff.toLocaleDateString('sv-SE')
}

/**
 * `sitemap.xml` (CONTRACTS C-9): the site pages, then every event page from the
 * last 12 months and upcoming, newest first. No `lastmod`: the public columns
 * carry no change date, and a guessed one teaches crawlers to ignore it.
 */
export function renderSitemap({ events, now }: { events: PublicEvent[]; now: Date }): string {
  const from = yearAgo({ now })
  const eventPaths = events
    // An event with no date yet is still to come.
    .filter((event) => !event.date || event.date >= from)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((event) => `/events/${encodeURIComponent(event.id)}/info`)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...[...SITE_PATHS, ...eventPaths].map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n')
}
