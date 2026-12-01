import { describe, expect, it } from 'vitest'
import { mkRegistration } from '../../test/factories'
import { standingsSeedIds } from './standingsSeed'

describe('standingsSeedIds', () => {
  it('lists the registered players, not a no-show, the waitlist or cancels (EV-D13)', () => {
    const registrations = [
      mkRegistration({ id: 'r1', playerId: 'played' }),
      mkRegistration({ id: 'r2', playerId: 'sat-out' }),
      mkRegistration({ id: 'r3', playerId: 'no-show', noShowAt: '2026-12-05T19:30:00Z' }),
      mkRegistration({ id: 'r4', playerId: 'waiting', status: 'waitlist' }),
      mkRegistration({ id: 'r5', playerId: 'gone', status: 'cancelled' }),
    ]
    expect(standingsSeedIds({ registrations })).toEqual(['played', 'sat-out'])
  })
})
