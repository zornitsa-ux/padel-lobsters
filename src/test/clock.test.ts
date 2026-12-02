import { describe, expect, it } from 'vitest'
import { atLock, beforeLock } from './clock'

// Written out by hand, so a change to the lock rule can't move the clocks the
// component tests use along with it.
describe('test clocks', () => {
  const tournament = { date: '2026-07-29', time: '19:00' }

  it('puts atLock at 07:00 on the day of a 19:00 event', () => {
    expect(atLock({ tournament })).toEqual(new Date(2026, 6, 29, 7))
  })

  it('puts beforeLock a day earlier', () => {
    expect(beforeLock({ tournament })).toEqual(new Date(2026, 6, 28, 7))
  })

  it('refuses an event with no date', () => {
    expect(() => atLock({ tournament: { date: null, time: '19:00' } })).toThrow()
  })
})
