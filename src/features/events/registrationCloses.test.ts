import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registrationClosesLine } from './registrationCloses'

const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Europe/Amsterdam'
})
afterAll(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

describe('registrationClosesLine', () => {
  const tournament = { date: '2026-06-10', time: '19:00' }

  it('names the lock, 12 hours before the start', () => {
    expect(registrationClosesLine({ tournament, now: new Date('2026-06-08T12:00:00+02:00') })).toBe(
      'Registration closes Wed 10 Jun, 07:00',
    )
  })

  it('says closed from the lock', () => {
    expect(registrationClosesLine({ tournament, now: new Date('2026-06-10T07:00:00+02:00') })).toBe(
      'Registration closed',
    )
  })

  it('crosses to the day before for a morning start', () => {
    const morning = { date: '2026-06-10', time: '09:30' }
    expect(
      registrationClosesLine({ tournament: morning, now: new Date('2026-06-08T12:00:00+02:00') }),
    ).toBe('Registration closes Tue 9 Jun, 21:30')
  })
})
