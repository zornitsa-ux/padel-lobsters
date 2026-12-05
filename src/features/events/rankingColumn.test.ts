import { describe, expect, it } from 'vitest'
import { podiumPlaces, rankingColumn } from './rankingColumn'
import type { EventStanding } from './eventStandings'

const row = (over: Partial<EventStanding>): EventStanding => ({
  id: 'p1',
  played: 4,
  won: 2,
  lost: 2,
  pointsFor: 40,
  pointsAgainst: 40,
  points: 40,
  place: 1,
  ...over,
})

describe('rankingColumn', () => {
  it('shows total points by default', () => {
    expect(rankingColumn({ byAverage: false }).value({ row: row({}) })).toBe(40)
  })

  it('shows the average to one decimal, a dash when there is none', () => {
    const { value } = rankingColumn({ byAverage: true })
    expect(value({ row: row({ average: 10 }) })).toBe('10.0')
    expect(value({ row: row({ average: undefined }) })).toBe('—')
  })

  it('rounds the average the same way in the table and on the podium', () => {
    // 2.15 is stored just under 2.15, so toFixed alone would show 2.1.
    const standings = [row({ average: 43 / 20 }), row({ id: 'p2', average: 1, place: 2 })]
    expect(rankingColumn({ byAverage: true }).value({ row: standings[0] })).toBe('2.2')
    const [first] = podiumPlaces({ standings, byAverage: true, nameOf: ({ row: r }) => r.id })
    expect(first.points).toBe(2.2)
  })
})
