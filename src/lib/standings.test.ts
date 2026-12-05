import { describe, expect, it } from 'vitest'
import {
  compareMexicanoForm,
  computeMexicanoStandings,
  computeTournamentStandings,
} from './standings'
import type { MatchForStandings } from './standings'

function match(
  overrides: Partial<MatchForStandings> & {
    team1Ids: (string | number)[]
    team2Ids: (string | number)[]
  },
): MatchForStandings {
  return {
    tournamentId: 't1',
    score1: 0,
    score2: 0,
    completed: true,
    ...overrides,
  }
}

describe('computeTournamentStandings', () => {
  it('returns [] when there are no matches', () => {
    expect(computeTournamentStandings('t1', [])).toEqual([])
  })

  it('returns [] when no matches belong to the given tournament', () => {
    const m = match({
      tournamentId: 't2',
      team1Ids: ['p1'],
      team2Ids: ['p2'],
      score1: 5,
      score2: 3,
    })
    expect(computeTournamentStandings('t1', [m])).toEqual([])
  })

  it('returns [] when all matches for the tournament are incomplete', () => {
    const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: 3, completed: false })
    expect(computeTournamentStandings('t1', [m])).toEqual([])
  })

  it('leaves out a completed match with a score missing (isMatchScored)', () => {
    const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: null })
    expect(computeTournamentStandings('t1', [m])).toEqual([])
  })

  it('accumulates points from score1 for team1 players', () => {
    const m = match({ team1Ids: ['p1', 'p2'], team2Ids: ['p3', 'p4'], score1: 7, score2: 3 })
    const standings = computeTournamentStandings('t1', [m])
    const p1 = standings.find((s) => s.id === 'p1')!
    expect(p1.points).toBe(7)
    expect(p1.pointsFor).toBe(7)
    expect(p1.pointsAgainst).toBe(3)
    expect(p1.played).toBe(1)
    expect(p1.won).toBe(1)
    expect(p1.lost).toBe(0)
  })

  it('accumulates points from score2 for team2 players', () => {
    const m = match({ team1Ids: ['p1', 'p2'], team2Ids: ['p3', 'p4'], score1: 7, score2: 3 })
    const standings = computeTournamentStandings('t1', [m])
    const p3 = standings.find((s) => s.id === 'p3')!
    expect(p3.points).toBe(3)
    expect(p3.won).toBe(0)
    expect(p3.lost).toBe(1)
  })

  it('draws: neither won nor lost incremented when scores are equal', () => {
    const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: 5 })
    const standings = computeTournamentStandings('t1', [m])
    const p1 = standings.find((s) => s.id === 'p1')!
    expect(p1.won).toBe(0)
    expect(p1.lost).toBe(0)
    expect(p1.points).toBe(5)
  })

  it('accumulates across multiple matches', () => {
    const m1 = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 6, score2: 4 })
    const m2 = match({ team1Ids: ['p1'], team2Ids: ['p3'], score1: 3, score2: 7 })
    const standings = computeTournamentStandings('t1', [m1, m2])
    const p1 = standings.find((s) => s.id === 'p1')!
    expect(p1.played).toBe(2)
    expect(p1.won).toBe(1)
    expect(p1.lost).toBe(1)
    expect(p1.points).toBe(9)
  })

  it('sorts by points descending', () => {
    const m1 = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 8, score2: 2 })
    const m2 = match({ team1Ids: ['p3'], team2Ids: ['p4'], score1: 6, score2: 4 })
    const [first, , , last] = computeTournamentStandings('t1', [m1, m2])
    expect(first.id).toBe('p1')
    expect(last.id).toBe('p2')
  })

  it('tiebreaks by matches won when points are equal', () => {
    // p1 and p2 both get 5 points, but p1 won their match while p2 lost theirs
    const m1 = match({ team1Ids: ['p1'], team2Ids: ['p3'], score1: 5, score2: 4 })
    const m2 = match({ team1Ids: ['p4'], team2Ids: ['p2'], score1: 6, score2: 5 })
    const standings = computeTournamentStandings('t1', [m1, m2])
    const ids = standings.map((s) => s.id)
    expect(ids.indexOf('p1')).toBeLessThan(ids.indexOf('p2'))
  })

  it('tiebreaks by head-to-head when points and wins are equal', () => {
    // p1 beats p2 directly; they otherwise have identical stats
    const m1 = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 6, score2: 5 })
    const m2 = match({ team1Ids: ['p1'], team2Ids: ['p3'], score1: 5, score2: 6 })
    const m3 = match({ team1Ids: ['p2'], team2Ids: ['p3'], score1: 6, score2: 5 })
    const standings = computeTournamentStandings('t1', [m1, m2, m3])
    // p1: 11pts 1W; p2: 11pts 1W; p1 beat p2 directly → p1 ranks higher
    const ids = standings.map((s) => s.id)
    expect(ids.indexOf('p1')).toBeLessThan(ids.indexOf('p2'))
  })

  it('coerces string/number tournamentId equivalently', () => {
    const m = match({ tournamentId: 42, team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: 3 })
    expect(computeTournamentStandings('42', [m])).toHaveLength(2)
    expect(computeTournamentStandings(42, [m])).toHaveLength(2)
  })

  it('accepts string scores', () => {
    const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: '7', score2: '3' })
    const standings = computeTournamentStandings('t1', [m])
    expect(standings.find((s) => s.id === 'p1')!.points).toBe(7)
  })

  it('excludes matches from other tournaments but includes the target ones', () => {
    const m1 = match({
      tournamentId: 't1',
      team1Ids: ['p1'],
      team2Ids: ['p2'],
      score1: 5,
      score2: 3,
    })
    const m2 = match({
      tournamentId: 't2',
      team1Ids: ['p3'],
      team2Ids: ['p4'],
      score1: 6,
      score2: 4,
    })
    const standings = computeTournamentStandings('t1', [m1, m2])
    const ids = standings.map((s) => s.id)
    expect(ids).toContain('p1')
    expect(ids).toContain('p2')
    expect(ids).not.toContain('p3')
    expect(ids).not.toContain('p4')
  })

  describe('playerIds seed', () => {
    it('includes seeded players with zero stats when they have no matches', () => {
      const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: 3 })
      const standings = computeTournamentStandings('t1', [m], ['p1', 'p2', 'p3'])
      expect(standings).toHaveLength(3)
      const p3 = standings.find((s) => s.id === 'p3')!
      expect(p3.played).toBe(0)
      expect(p3.points).toBe(0)
    })

    it('deduplicates IDs that appear in both seed list and matches', () => {
      const m = match({ team1Ids: ['p1'], team2Ids: ['p2'], score1: 5, score2: 3 })
      const standings = computeTournamentStandings('t1', [m], ['p1', 'p2'])
      expect(standings).toHaveLength(2)
    })

    it('coerces numeric seed IDs to strings', () => {
      const m = match({ team1Ids: ['1'], team2Ids: ['2'], score1: 5, score2: 3 })
      const standings = computeTournamentStandings('t1', [m], [1, 2, 3])
      expect(standings).toHaveLength(3)
    })
  })
})

describe('computeMexicanoStandings', () => {
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id)
  const row = (rows: { id: string }[], id: string) => rows.find((r) => r.id === id)

  it('returns nothing before a match is scored', () => {
    const unscored = { ...match({ team1Ids: ['a', 'b'], team2Ids: ['c', 'd'] }), completed: false }
    expect(
      computeMexicanoStandings({
        tournamentId: 't1',
        matches: [{ ...unscored, score1: null, score2: null }],
      }),
    ).toEqual([])
  })

  it('ranks by average, so a sit-out costs nothing', () => {
    const rows = computeMexicanoStandings({
      tournamentId: 't1',
      matches: [
        match({ team1Ids: ['a', 'b'], team2Ids: ['c', 'd'], score1: 16, score2: 8 }),
        // e sat out round 1, d sits out round 2.
        match({ team1Ids: ['a', 'e'], team2Ids: ['b', 'c'], score1: 14, score2: 10 }),
      ],
    })
    expect(ids(rows)).toEqual(['a', 'e', 'b', 'c', 'd'])
    expect(row(rows, 'a')).toMatchObject({ played: 2, won: 2, pointsFor: 30, average: 15 })
    expect(row(rows, 'e')).toMatchObject({ played: 1, average: 14 })
  })

  it('counts a draw as half a win, then ranks by win share', () => {
    const rows = computeMexicanoStandings({
      tournamentId: 't1',
      matches: [
        match({ team1Ids: ['a', 'p1'], team2Ids: ['q1', 'q2'], score1: 12, score2: 12 }),
        match({ team1Ids: ['a', 'p2'], team2Ids: ['q3', 'q4'], score1: 12, score2: 11 }),
        match({ team1Ids: ['b', 'p3'], team2Ids: ['q5', 'q6'], score1: 12, score2: 13 }),
        match({ team1Ids: ['b', 'p4'], team2Ids: ['q7', 'q8'], score1: 12, score2: 11 }),
      ],
    })
    expect(row(rows, 'a')).toMatchObject({ average: 12, won: 1, lost: 0, winShare: 0.75 })
    expect(row(rows, 'b')).toMatchObject({ average: 12, won: 1, lost: 1, winShare: 0.5 })
    expect(ids(rows).indexOf('a')).toBeLessThan(ids(rows).indexOf('b'))
  })

  it('keeps a leaver with their matches, and puts a player with none last', () => {
    const rows = computeMexicanoStandings({
      tournamentId: 't1',
      matches: [
        match({ team1Ids: ['a', 'leaver'], team2Ids: ['c', 'd'], score1: 4, score2: 20 }),
        match({ team1Ids: ['a', 'c'], team2Ids: ['d', 'e'], score1: 12, score2: 12 }),
      ],
      playerIds: ['unplayed', 'leaver', 'a', 'c', 'd', 'e'],
    })
    expect(ids(rows).at(-1)).toBe('unplayed')
    expect(row(rows, 'unplayed')).toMatchObject({ played: 0, average: null, winShare: null })
    expect(row(rows, 'leaver')).toMatchObject({ played: 1, lost: 1, average: 4 })
    expect(ids(rows).indexOf('leaver')).toBeLessThan(ids(rows).indexOf('unplayed'))
  })

  it('breaks a tie by head to head between opponents', () => {
    const rows = computeMexicanoStandings({
      tournamentId: 't1',
      matches: [
        match({ team1Ids: ['c', 'x1'], team2Ids: ['d', 'x2'], score1: 14, score2: 10 }),
        match({ team1Ids: ['d', 'x3'], team2Ids: ['y1', 'y2'], score1: 14, score2: 10 }),
        match({ team1Ids: ['c', 'x4'], team2Ids: ['y3', 'y4'], score1: 10, score2: 14 }),
      ],
      playerIds: ['d', 'c'],
    })
    expect(row(rows, 'c')).toMatchObject({ average: 12, winShare: 0.5 })
    expect(row(rows, 'd')).toMatchObject({ average: 12, winShare: 0.5 })
    expect(ids(rows).filter((id) => id === 'c' || id === 'd')).toEqual(['c', 'd'])
  })

  it('leaves two who never met tied, in the order given', () => {
    const matches = [
      match({ team1Ids: ['e', 'z1'], team2Ids: ['z2', 'z3'], score1: 14, score2: 10 }),
      match({ team1Ids: ['e', 'z4'], team2Ids: ['z5', 'z6'], score1: 10, score2: 14 }),
      match({ team1Ids: ['f', 'w1'], team2Ids: ['w2', 'w3'], score1: 14, score2: 10 }),
      match({ team1Ids: ['f', 'w4'], team2Ids: ['w5', 'w6'], score1: 10, score2: 14 }),
    ]
    const pair = (seed: string[]) =>
      ids(computeMexicanoStandings({ tournamentId: 't1', matches, playerIds: seed })).filter(
        (id) => id === 'e' || id === 'f',
      )
    expect(pair(['e', 'f'])).toEqual(['e', 'f'])
    expect(pair(['f', 'e'])).toEqual(['f', 'e'])
  })

  it('does not count partners as head to head', () => {
    const rows = computeMexicanoStandings({
      tournamentId: 't1',
      matches: [
        match({ team1Ids: ['g', 'h'], team2Ids: ['v1', 'v2'], score1: 14, score2: 10 }),
        match({ team1Ids: ['g', 'v3'], team2Ids: ['v4', 'v5'], score1: 10, score2: 14 }),
        match({ team1Ids: ['h', 'v6'], team2Ids: ['v7', 'v8'], score1: 10, score2: 14 }),
      ],
      playerIds: ['h', 'g'],
    })
    expect(ids(rows).filter((id) => id === 'g' || id === 'h')).toEqual(['h', 'g'])
  })
})

describe('compareMexicanoForm', () => {
  const form = (id: string, average: number, winShare: number) => ({ id, average, winShare })

  it('ranks by average, then win share, then head to head', () => {
    const sorted = (h2h: Record<string, number>) =>
      [form('a', 12, 0.5), form('b', 14, 0.5), form('c', 12, 1), form('d', 12, 0.5)]
        .sort((a, b) => compareMexicanoForm({ a, b, h2h }))
        .map((f) => f.id)
    expect(sorted({})).toEqual(['b', 'c', 'a', 'd'])
    expect(sorted({ 'd:a': 1, 'a:d': -1 })).toEqual(['b', 'c', 'd', 'a'])
  })

  it('is 0 for two still tied', () => {
    expect(compareMexicanoForm({ a: form('a', 12, 0.5), b: form('b', 12, 0.5), h2h: {} })).toBe(0)
  })
})
