// Returns today's date as a YYYY-MM-DD string in the user's local timezone.
// Using arithmetic avoids the UTC-offset misclassification that `new Date().toISOString()` causes.
export function localDateString(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Returns true only when the tournament date is strictly before today (local time).
// A tournament whose date equals today is NOT considered past — the draw runs on the day.
//
// `now` is injectable for testing — production callers should leave it default
// so the function reads from the real clock.
export function isTournamentPast(
  tournamentDate: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!tournamentDate) return false
  return tournamentDate < localDateString(now)
}

// True from the event day on (local time). Every event has a date: the event
// form requires one.
export function isEventDayReached({ date, now = new Date() }: { date: string; now?: Date }) {
  return date <= localDateString(now)
}

// "26 Jul" for a "YYYY-MM-DD" date column, read as local midnight.
export function formatDayMonth({ date }: { date: string }): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })
}
