import { isEventFinished, isEventUpcoming } from '../features/events/eventPhase.js'
import type { PublicEvent } from '../features/events/public/publicEventHelpers.js'
import { tournamentStartMs } from '../lib/tournamentStart.js'

const MAX_PAST = 24

// The start as the app reads it: `9:30` and a blank time (19:00) sort by the clock.
const startMs = (event: PublicEvent): number => tournamentStartMs(event) ?? 0

/**
 * The calendar's two lists (CONTRACTS C-2): upcoming events soonest first, then
 * finished ones newest first. An event is finished at its scheduled end, as in
 * the app (event-system EV-D1).
 */
export function splitCalendarEvents({ events, now }: { events: PublicEvent[]; now: Date }): {
  upcoming: PublicEvent[]
  past: PublicEvent[]
} {
  const byStart = [...events].sort((a, b) => startMs(a) - startMs(b))
  return {
    upcoming: byStart.filter((tournament) => isEventUpcoming({ tournament, now })),
    past: byStart
      .filter((tournament) => isEventFinished({ tournament, now }))
      .reverse()
      .slice(0, MAX_PAST),
  }
}
