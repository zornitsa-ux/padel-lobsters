import { describe, expect, it } from 'vitest'
import finishedCases from '../../../supabase/tests/event_finished_cases.json'
import lockedCases from '../../../supabase/tests/event_locked_cases.json'
import { isEventFinished, isEventLocked, isRosterHidden, ratingsApplied } from './eventFinished'
import { pinTimeZone } from '../../test/clock'

// The client parses an event's start in local time; the database in
// Europe/Amsterdam. Pin the zone so the cases mean the same here.
pinTimeZone({ zone: 'Europe/Amsterdam' })

type FinishedCase = {
  name: string
  date: string | null
  time: string | null
  duration: number | null
  status: string
  now: string
  finished: boolean
}

// The same cases supabase/tests/event_clock.sh runs through
// private.event_finished (event-system CONTRACTS C-4).
describe('isEventFinished, shared with the database', () => {
  it.each(finishedCases.cases as FinishedCase[])('$name', ({ now, finished, ...tournament }) => {
    expect(isEventFinished({ tournament, now: new Date(now) })).toBe(finished)
  })
})

type LockedCase = {
  name: string
  date: string | null
  time: string | null
  now: string
  locked: boolean
}

// The same cases supabase/tests/event_clock.sh runs through
// private.event_locked (event-system CONTRACTS C-9).
describe('isEventLocked, shared with the database', () => {
  it.each(lockedCases.cases as LockedCase[])('$name', ({ now, locked, ...tournament }) => {
    expect(isEventLocked({ tournament, now: new Date(now) })).toBe(locked)
  })
})

describe('isRosterHidden', () => {
  const after = new Date('2026-06-10T21:00:00+02:00')
  const event = (over: Record<string, unknown>) => ({
    status: 'upcoming',
    date: '2026-06-10',
    time: '19:00',
    duration: 90,
    ...over,
  })

  it('keeps a finished Americano on screen until ratings are applied', () => {
    expect(isRosterHidden({ tournament: event({ format: 'lobster_matching' }), now: after })).toBe(
      false,
    )
    const applied = event({ format: 'lobster_matching', status: 'completed' })
    expect(isRosterHidden({ tournament: applied, now: after })).toBe(true)
  })

  it('puts King of the Court away when it finishes', () => {
    const kotc = event({ format: 'king_of_court' })
    expect(isRosterHidden({ tournament: kotc, now: new Date('2026-06-10T20:00:00+02:00') })).toBe(
      false,
    )
    expect(isRosterHidden({ tournament: kotc, now: after })).toBe(true)
  })
})

describe('ratingsApplied', () => {
  it('reads the status Apply ratings writes last', () => {
    expect(ratingsApplied({ status: 'completed' })).toBe(true)
    expect(ratingsApplied({ status: 'active' })).toBe(false)
    expect(ratingsApplied({ status: 'upcoming' })).toBe(false)
  })
})
