import { describe, expect, it, vi } from 'vitest'
import { buildGoogleCalendarUrl, buildTournamentIcs, downloadTournamentIcs } from './calendar'

// A stand-in format for a preset not played on court, until one exists.
const OFF_COURT = 'off_court_test'
vi.mock('../features/events/presets', async (load) => {
  const presets = await load<typeof import('../features/events/presets')>()
  return {
    ...presets,
    playsOnCourt: ({ format }: { format?: string | null }) =>
      format !== OFF_COURT && presets.playsOnCourt({ format }),
  }
})

const friday = {
  id: 't9',
  name: 'Friday Americano',
  date: '2026-06-26',
  time: '19:00',
  duration: 90,
  location: 'Padel Club',
  format: 'lobster_matching',
  maxPlayers: 16,
  notes: 'Bring a towel.',
}

const details = (event: Parameters<typeof buildGoogleCalendarUrl>[0]) =>
  new URL(buildGoogleCalendarUrl(event)!).searchParams.get('details')

describe('calendar invites describe the event', () => {
  it("opens with the event's name, not a generic line", () => {
    expect(details(friday)).toBe(
      [
        'Friday Americano',
        'Format: Americano - Lobster Matching',
        'Max players: 16',
        'Bring a towel.',
        '',
        'See you on court!',
      ].join('\n'),
    )
  })

  it('names the event in both alarms', () => {
    const ics = buildTournamentIcs(friday)!
    expect(ics).toContain('DESCRIPTION:Friday Americano is tomorrow')
    expect(ics).toContain('DESCRIPTION:Friday Americano starts in 2 hours')
    expect(ics).not.toContain('Padel Lobsters tournament')
    expect(ics).not.toContain('grab your gear')
  })

  it('takes the title, times, place and length from the event', () => {
    const url = new URL(buildGoogleCalendarUrl(friday)!)
    expect(url.searchParams.get('text')).toBe('🦞 Friday Americano')
    expect(url.searchParams.get('location')).toBe('Padel Club')
    const start = new Date(2026, 5, 26, 19, 0)
    const end = new Date(start.getTime() + 90 * 60_000)
    const utc = (d: Date) =>
      d
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '')
    expect(url.searchParams.get('dates')).toBe(`${utc(start)}/${utc(end)}`)
  })

  it('leaves out "See you on court!" for a preset not played on court', () => {
    const offCourt = { ...friday, format: OFF_COURT }
    expect(details(offCourt)).not.toContain('See you on court!')
    expect(buildTournamentIcs(offCourt)).not.toContain('See you on court!')
  })
})

describe('calendar helpers', () => {
  it('names the format, not its stored value', () => {
    const url = buildGoogleCalendarUrl({ id: 't3', date: '2026-06-22', format: 'lobster_matching' })
    expect(new URL(url!).searchParams.get('details')).toContain(
      'Format: Americano - Lobster Matching',
    )
  })

  it('returns null outputs when tournament date is missing', () => {
    expect(buildTournamentIcs({ id: 't1' })).toBeNull()
    expect(buildGoogleCalendarUrl({ id: 't1' })).toBeNull()
    expect(downloadTournamentIcs({ id: 't1' })).toBe(false)
  })

  it('builds an ICS payload with event and alarm blocks', () => {
    const ics = buildTournamentIcs({
      id: 't1',
      name: 'Lobster Open',
      date: '2026-06-20',
      time: '19:30',
      duration: 120,
      location: 'Amsterdam',
      format: 'Americano',
      maxPlayers: 16,
    })

    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('SUMMARY:')
    expect(ics).toContain('BEGIN:VALARM')
    expect(ics).toContain('TRIGGER;RELATED=START:-PT24H')
    expect(ics).toContain('TRIGGER;RELATED=START:-PT2H')
  })

  it('builds a Google Calendar URL with key event params', () => {
    const url = buildGoogleCalendarUrl({
      id: 't2',
      name: 'Lobster Cup',
      date: '2026-06-21',
      time: '20:00',
      duration: 90,
      location: 'Rotterdam',
    })

    expect(url).toBeTruthy()
    const parsed = new URL(url as string)
    expect(parsed.origin + parsed.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE')
    expect(parsed.searchParams.get('text')).toContain('Lobster Cup')
    expect(parsed.searchParams.get('location')).toBe('Rotterdam')
    expect(parsed.searchParams.get('dates')).toContain('/')
  })
})
