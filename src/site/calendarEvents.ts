import { isEventFinished, isEventUpcoming } from '../features/events/eventPhase.js'
import type { PublicEvent } from '../features/events/public/publicEventHelpers.js'

const MAX_PAST = 24

const startKey = ({ date, time }: PublicEvent): string => `${date} ${time}`

/**
 * The calendar's two lists (CONTRACTS C-2): upcoming events soonest first, then
 * finished ones newest first. An event is finished at its scheduled end, as in
 * the app (event-system EV-D1).
 */
export function splitCalendarEvents({ events, now }: { events: PublicEvent[]; now: Date }): {
  upcoming: PublicEvent[]
  past: PublicEvent[]
} {
  const byStart = [...events].sort((a, b) => startKey(a).localeCompare(startKey(b)))
  return {
    upcoming: byStart.filter((tournament) => isEventUpcoming({ tournament, now })),
    past: byStart
      .filter((tournament) => isEventFinished({ tournament, now }))
      .reverse()
      .slice(0, MAX_PAST),
  }
}
