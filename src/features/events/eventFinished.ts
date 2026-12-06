import { ratingsOn } from './presets.js'
import { tournamentStartMs } from '../../lib/tournamentStart.js'
import { DEFAULT_EVENT_DURATION_MINUTES } from '../../lib/normalise.js'

/** Only the tournament fields the finished rule reads. */
export type OverTournament = {
  status: string
  format?: string | null
  date?: string | null
  time?: string | null
  duration?: number | null
}

/** The scheduled end: start + duration (90 minutes when none is stored). */
export function eventEndMs({
  tournament,
}: {
  tournament: Pick<OverTournament, 'date' | 'time' | 'duration'>
}): number | null {
  const start = tournamentStartMs(tournament)
  const minutes = tournament.duration ?? DEFAULT_EVENT_DURATION_MINUTES
  return start == null ? null : start + minutes * 60_000
}

/**
 * Ratings applied. `status` is the authority, not `completedAt`: Apply ratings
 * can write the ratings and then fail the status write, and the retry path
 * keys off `status`.
 */
export const ratingsApplied = ({ status }: { status?: string | null }): boolean =>
  status === 'completed'

/**
 * Finished at the scheduled end, for every format, or once ratings are applied
 * (event-system EV-D1). The database's `private.event_finished` is the same
 * rule; both run the cases in supabase/tests/event_finished_cases.json.
 */
export function isEventFinished({
  tournament,
  now = new Date(),
}: {
  tournament: OverTournament
  now?: Date
}): boolean {
  if (ratingsApplied(tournament)) return true
  const end = eventEndMs({ tournament })
  return end != null && now.getTime() >= end
}

/** Hours before the start at which the registration list locks (EV-D12). */
export const LOCK_HOURS = 12

/** The lock: the start minus 12 hours. Null when the event has no date. */
export function eventLockMs({
  tournament,
}: {
  tournament: Pick<OverTournament, 'date' | 'time'>
}): number | null {
  const start = tournamentStartMs(tournament)
  return start == null ? null : start - LOCK_HOURS * 3_600_000
}

/**
 * From the lock the registration list is frozen and the schedule is in charge
 * (event-system DESIGN Principles, C-9). No date counts as locked, as in the
 * database's `private.event_locked`; both run the cases in
 * supabase/tests/event_locked_cases.json.
 */
export function isEventLocked({
  tournament,
  now = new Date(),
}: {
  tournament: Pick<OverTournament, 'date' | 'time'>
  now?: Date
}): boolean {
  const lock = eventLockMs({ tournament })
  return lock == null || now.getTime() >= lock
}

/**
 * Whether the registration list is put away. A rated event keeps it until its
 * ratings are applied, since Replace works from it on the night; any other
 * event puts it away when it finishes. Edits stop earlier, at the lock.
 */
export function isRosterHidden({
  tournament,
  now = new Date(),
}: {
  tournament: OverTournament
  now?: Date
}): boolean {
  if (ratingsOn(tournament)) return ratingsApplied(tournament)
  return isEventFinished({ tournament, now })
}
