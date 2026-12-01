import { describe, expect, it } from 'vitest'
import { isOfferOpen } from './transferStatus'

describe('isOfferOpen (EV-D12)', () => {
  const tournaments = [{ id: 't1', date: '2026-06-10', time: '19:00' }]
  const pending = { status: 'pending', tournamentId: 't1' }

  it('is open before the lock', () => {
    const now = new Date(2026, 5, 10, 6, 59)
    expect(isOfferOpen({ transfer: pending, tournaments, now })).toBe(true)
  })

  it('is closed from the lock, 12 hours before the start', () => {
    const now = new Date(2026, 5, 10, 7, 0)
    expect(isOfferOpen({ transfer: pending, tournaments, now })).toBe(false)
  })

  it('is closed once answered, or for an event it can not find', () => {
    const now = new Date(2026, 5, 9, 12)
    expect(isOfferOpen({ transfer: { ...pending, status: 'accepted' }, tournaments, now })).toBe(
      false,
    )
    expect(isOfferOpen({ transfer: { ...pending, tournamentId: 'tx' }, tournaments, now })).toBe(
      false,
    )
  })
})
