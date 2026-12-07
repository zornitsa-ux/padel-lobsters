import { describe, expect, it } from 'vitest'
import type { PublicEvent } from '../features/events/public/publicEventHelpers'
import { splitCalendarEvents } from './calendarEvents'

const event = (over: Partial<PublicEvent> & { id: string }): PublicEvent =>
  ({
    name: over.id,
    date: '2030-06-10',
    time: '19:00',
    duration: 120,
    status: 'upcoming',
    format: 'lobster_matching',
    ...over,
  }) as PublicEvent

const NOW = new Date('2030-06-10T12:00:00')
const ids = (events: PublicEvent[]) => events.map((e) => e.id)

describe('splitCalendarEvents', () => {
  it('lists upcoming events soonest first and past ones newest first', () => {
    const { upcoming, past } = splitCalendarEvents({
      now: NOW,
      events: [
        event({ id: 'next-month', date: '2030-07-01' }),
        event({ id: 'last-year', date: '2029-06-01', status: 'completed' }),
        event({ id: 'tonight' }),
        event({ id: 'last-week', date: '2030-06-03', status: 'completed' }),
      ],
    })
    expect(ids(upcoming)).toEqual(['tonight', 'next-month'])
    expect(ids(past)).toEqual(['last-week', 'last-year'])
  })

  it('orders events on one day by the clock, however the time is written', () => {
    const { upcoming } = splitCalendarEvents({
      now: NOW,
      events: [
        event({ id: 'evening', date: '2030-06-20', time: '19:00' }),
        event({ id: 'no-time', date: '2030-06-20', time: '' }),
        event({ id: 'morning', date: '2030-06-20', time: '9:30' }),
      ],
    })
    expect(ids(upcoming)).toEqual(['morning', 'evening', 'no-time'])
  })

  it('counts an event as past from its scheduled end, whatever its status (EV-D1)', () => {
    const { upcoming, past } = splitCalendarEvents({
      now: NOW,
      events: [
        event({ id: 'never-completed', date: '2030-05-01', format: 'king_of_court' }),
        event({ id: 'running', time: '11:00' }),
        event({ id: 'over-this-morning', time: '08:00' }),
      ],
    })
    expect(ids(upcoming)).toEqual(['running'])
    expect(ids(past)).toEqual(['over-this-morning', 'never-completed'])
  })

  it('keeps the 24 newest past events', () => {
    const events = Array.from({ length: 30 }, (_, i) =>
      event({ id: `e${i}`, date: `2029-01-${String(i + 1).padStart(2, '0')}` }),
    )
    const { past } = splitCalendarEvents({ now: NOW, events })
    expect(past).toHaveLength(24)
    expect(past[0].id).toBe('e29')
  })
})
