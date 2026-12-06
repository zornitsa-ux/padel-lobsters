import { SITE_NAME, SITE_URL } from '../../siteMeta.js'
import { pricePerEntry } from '../features/events/eventHelpers.js'
import {
  isFull,
  isOpenToJoin,
  type PublicEvent,
} from '../features/events/public/publicEventHelpers.js'
import { hasStartTime, tournamentStartMs } from '../lib/tournamentStart.js'

const SCHEMA = 'https://schema.org'
const pad = (n: number): string => String(n).padStart(2, '0')

// "+01:00" or "+02:00": Amsterdam's offset at that moment.
const amsterdamOffset = (ms: number): string => {
  const name = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Amsterdam',
    timeZoneName: 'longOffset',
  })
    .formatToParts(new Date(ms))
    .find((part) => part.type === 'timeZoneName')?.value
  return name?.replace('GMT', '') || '+00:00'
}

// The clock time the event is stored with, marked as Amsterdam time.
const amsterdamIso = (ms: number): string => {
  const d = new Date(ms)
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${amsterdamOffset(ms)}`
}

/** `SportsEvent` data for an event page (public-site C-8). Null without a date. */
export function eventJsonLd({
  event,
  imageUrl,
  now,
}: {
  event: PublicEvent
  imageUrl: string
  now: Date
}): object | null {
  const start = tournamentStartMs(event)
  if (start == null) return null
  const url = `${SITE_URL}/events/${event.id}/info`
  const canJoin = isOpenToJoin({ event, now }) && !isFull({ event })
  return {
    '@context': SCHEMA,
    '@type': 'SportsEvent',
    name: event.name,
    // Without a clock time the day is all the page states.
    ...(hasStartTime(event)
      ? {
          startDate: amsterdamIso(start),
          endDate: amsterdamIso(start + event.duration * 60_000),
        }
      : { startDate: event.date }),
    eventStatus: `${SCHEMA}/EventScheduled`,
    eventAttendanceMode: `${SCHEMA}/OfflineEventAttendanceMode`,
    ...(event.location && {
      location: { '@type': 'Place', name: event.location, address: event.location },
    }),
    organizer: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    offers: {
      '@type': 'Offer',
      price: pricePerEntry(event).toFixed(2),
      priceCurrency: 'EUR',
      availability: `${SCHEMA}/${canJoin ? 'InStock' : 'SoldOut'}`,
      url,
    },
    image: imageUrl,
    url,
  }
}
