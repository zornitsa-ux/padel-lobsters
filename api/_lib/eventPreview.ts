import { formatLabel } from '../../src/lib/formatLabels.js'
import { SITE_NAME } from '../../siteMeta.js'

// Link previews for shared event links. Event facts only: no player data,
// and no spot count, because WhatsApp and Instagram cache previews.

export interface PreviewEvent {
  id: string
  name: string | null
  date: string | null
  time: string | null
  location: string | null
  format: string | null
  status: string | null
}

export const IMAGE_SIZE = { width: 1200, height: 630 }

const PREVIEW_COLUMNS = 'id,name,date,time,location,format,status'
const FETCH_TIMEOUT_MS = 2500
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isEventId = (id: string | null): id is string => !!id && UUID.test(id)

export type PreviewLookup =
  | { status: 'found'; event: PreviewEvent }
  | { status: 'missing' }
  | { status: 'failed' }

export async function lookupPreviewEvent({
  supabaseUrl,
  anonKey,
  id,
}: {
  supabaseUrl: string
  anonKey: string
  id: string
}): Promise<PreviewLookup> {
  if (!supabaseUrl || !anonKey) return { status: 'failed' }
  const url = `${supabaseUrl}/rest/v1/tournaments?select=${PREVIEW_COLUMNS}&id=eq.${id}&limit=1`
  try {
    const res = await fetch(url, {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      // A crawler gives up after a few seconds; fall back before it does.
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) return { status: 'failed' }
    const rows = (await res.json()) as PreviewEvent[]
    return rows[0] ? { status: 'found', event: rows[0] } : { status: 'missing' }
  } catch {
    return { status: 'failed' }
  }
}

// Date-only strings are calendar dates: format them in UTC so the server's
// timezone can't shift the day.
export const formatPreviewDate = ({ date, time }: Pick<PreviewEvent, 'date' | 'time'>): string => {
  if (!date) return ''
  const d = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  return time ? `${day} · ${time}` : day
}

// Event dates are Amsterdam calendar dates.
export const todayInAmsterdam = (now = new Date()): string =>
  now.toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' })

// Started, finished or past: the link no longer leads to a sign-up.
export const isClosed = ({ event, today }: { event: PreviewEvent; today: string }): boolean =>
  event.status !== 'upcoming' || (!!event.date && event.date < today)

export function previewText({ event, today }: { event: PreviewEvent; today: string }): {
  title: string
  description: string
} {
  const when = formatPreviewDate(event)
  const what = event.format ? formatLabel(event.format) : ''
  const details = [when, event.location, what].filter(Boolean).join(' · ')
  const ask = isClosed({ event, today })
    ? `Sign-ups are closed. See what's coming up on ${SITE_NAME}.`
    : `See the details and join on ${SITE_NAME}.`
  return {
    title: event.name || `${SITE_NAME} event`,
    description: `${details}${details ? '. ' : ''}${ask}`,
  }
}

// Changes whenever a fact on the image changes, so an edited event gets a new
// image URL instead of a cached old one.
export const imageVersion = ({ event }: { event: PreviewEvent }): string => {
  const key = [event.name, event.date, event.time, event.location, event.format].join('|')
  let hash = 5381
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

export const imageUrlFor = ({ origin, event }: { origin: string; event: PreviewEvent }): string =>
  `${origin}/api/event-image?id=${event.id}&v=${imageVersion({ event })}`

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** The `<title>`, description and link-preview tags for an event page's `<head>`. */
export function previewHeadTags({
  title,
  description,
  pageUrl,
  imageUrl,
}: {
  title: string
  description: string
  pageUrl: string
  imageUrl: string
}): string {
  const meta = (attr: 'property' | 'name', key: string, value: string) =>
    `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`
  return [
    `<title>${escapeHtml(title)} · ${SITE_NAME}</title>`,
    meta('name', 'description', description),
    meta('property', 'og:site_name', SITE_NAME),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:url', pageUrl),
    meta('property', 'og:image', imageUrl),
    meta('property', 'og:image:width', String(IMAGE_SIZE.width)),
    meta('property', 'og:image:height', String(IMAGE_SIZE.height)),
    meta('name', 'twitter:card', 'summary_large_image'),
  ].join('\n')
}
