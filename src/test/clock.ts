import { afterAll, beforeAll } from 'vitest'
import { eventLockMs, type OverTournament } from '../features/events/eventFinished'

// Clocks for tests that fake Date around an event's lock (EV-D12), worked out
// from the same rule the app uses rather than by hand.

type Scheduled = { tournament: Pick<OverTournament, 'date' | 'time'> }

/** The moment the event locks: 12 hours before its start. */
export function atLock({ tournament }: Scheduled): Date {
  const lock = eventLockMs({ tournament })
  if (lock == null) throw new Error('atLock: the event has no date')
  return new Date(lock)
}

/** A day before the lock, while the registration list is still open. */
export function beforeLock({ tournament }: Scheduled): Date {
  return new Date(atLock({ tournament }).getTime() - 24 * 3_600_000)
}

/**
 * Pins process.env.TZ for the calling test file. The client reads an event's
 * start in local time, the database in Europe/Amsterdam.
 */
export function pinTimeZone({ zone }: { zone: string }): void {
  const previous = process.env.TZ
  beforeAll(() => {
    process.env.TZ = zone
  })
  afterAll(() => {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  })
}
