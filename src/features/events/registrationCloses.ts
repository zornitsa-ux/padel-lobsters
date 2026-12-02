import { eventLockMs, isEventLocked } from './eventFinished'
import type { OverTournament } from './eventFinished'

/** Said when a signup is refused at the lock (`registration_closed`), and in its place. */
export const REGISTRATION_CLOSED_MESSAGE = 'Registration closed 12 hours before the start.'

/** When the lock falls, as players see it: "Tue 9 Jun, 07:00". */
export function lockLabel({ lockMs }: { lockMs: number }): string {
  const at = new Date(lockMs)
  const day = at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

/** "Registration closes Tue 9 Jun, 07:00", or "Registration closed" from the lock. */
export function registrationClosesLine({
  tournament,
  now = new Date(),
}: {
  tournament: Pick<OverTournament, 'date' | 'time'>
  now?: Date
}): string {
  const lockMs = eventLockMs({ tournament })
  if (lockMs == null || isEventLocked({ tournament, now })) return 'Registration closed'
  return `Registration closes ${lockLabel({ lockMs })}`
}
