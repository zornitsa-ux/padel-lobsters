import { describe, expect, it } from 'vitest'
import { mkMatch, mkRegistration } from '../../test/factories'
import { eventStandings, placingIn, standingsSeedIds } from './eventStandings'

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

// One no-show, replaced in every match by a sub who has no registration.
const registrations = [
  mkRegistration({ id: 'r1', playerId: 'a' }),
  mkRegistration({ id: 'r2', playerId: 'b' }),
  mkRegistration({ id: 'r3', playerId: 'c' }),
  mkRegistration({ id: 'r4', playerId: 'no-show', noShowAt: '2026-12-05T19:30:00Z' }),
]
const match = (
  id: string,
  team1Ids: string[],
  team2Ids: string[],
  score1: number,
  score2: number,
) => mkMatch({ id, tournamentId: 't1', team1Ids, team2Ids, score1, score2, completed: true })
const matches = [
  match('m1', ['sub', 'a'], ['b', 'c'], 9, 7),
  match('m2', ['sub', 'b'], ['a', 'c'], 10, 6),
]

describe('eventStandings', () => {
  it('ranks a sub from their matches and leaves the no-show out (EV-D13)', () => {
    const ids = eventStandings({ tournamentId: 't1', format: null, matches, registrations }).map(
      (s) => s.id,
    )
    expect(ids[0]).toBe('sub')
    expect(ids).not.toContain('no-show')
    expect(ids).toHaveLength(4)
  })

  it('ignores a match with a score missing', () => {
    const half = mkMatch({
      id: 'm3',
      tournamentId: 't1',
      team1Ids: ['c', 'a'],
      team2Ids: ['b', 'sub'],
      score1: 15,
      score2: null,
      completed: true,
    })
    const standings = eventStandings({
      tournamentId: 't1',
      format: null,
      matches: [...matches, half],
      registrations,
    })
    expect(standings.find((s) => s.id === 'c')?.played).toBe(2)
  })
})

describe('placingIn', () => {
  const standings = eventStandings({ tournamentId: 't1', format: null, matches, registrations })

  it('gives the place out of everyone ranked', () => {
    expect(placingIn({ standings, playerId: 'sub' })).toEqual({ rank: 1, total: 4 })
  })

  it('is null for someone not ranked, such as the no-show', () => {
    expect(placingIn({ standings, playerId: 'no-show' })).toBeNull()
  })
})

describe('eventStandings by preset (C-14)', () => {
  // a plays twice for 24 points (12 a match); b once, for 20.
  const twoRules = [
    match('m1', ['a', 'x'], ['y', 'z'], 12, 10),
    match('m2', ['a', 'y'], ['x', 'z'], 12, 10),
    match('m3', ['b', 'w'], ['v', 'u'], 20, 4),
  ]
  const standings = (format: string | null) =>
    eventStandings({ tournamentId: 't1', format, matches: twoRules, registrations: [] })
  const aAndB = (format: string | null) =>
    standings(format)
      .map((s) => s.id)
      .filter((id) => id === 'a' || id === 'b')

  it('ranks an Americano by total points', () => {
    expect(aAndB('lobster_matching')).toEqual(['a', 'b'])
  })

  it('ranks a Mexicano by average, with the average on each row', () => {
    expect(aAndB('mexicano')).toEqual(['b', 'a'])
    expect(standings('mexicano').find((s) => s.id === 'a')?.average).toBe(12)
  })
})
