import { describe, expect, it } from 'vitest'
import { drawRound, drawSeed, type DrawRoundInput } from './drawRound'
import type { MexicanoStanding } from '../../../lib/standings'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)

// p1 strongest, descending.
const levelsFor = (players: string[]) =>
  Object.fromEntries(players.map((id, i) => [id, 10 - i * 0.5]))

const base = (over: Partial<DrawRoundInput> = {}): DrawRoundInput => {
  const players = over.inPlayerIds ?? ids(8)
  return {
    round: 1,
    inPlayerIds: players,
    courts: ['1', '2', '3'],
    levels: levelsFor(players),
    standings: [],
    headToHead: {},
    sitCounts: {},
    satLastRound: [],
    seed: 7,
    ...over,
  }
}

const row = (
  id: string,
  average: number | null,
  winShare: number | null = 0.5,
): MexicanoStanding => ({
  id,
  played: average == null ? 0 : 1,
  won: 0,
  lost: 0,
  pointsFor: average ?? 0,
  pointsAgainst: 0,
  points: average ?? 0,
  average,
  winShare: average == null ? null : winShare,
})

const onCourt = (draw: ReturnType<typeof drawRound>) =>
  draw.courts.flatMap((c) => [...c.team1, ...c.team2])

describe('drawRound: courts', () => {
  it('uses one court per four players, at most the courts there are', () => {
    expect(drawRound(base({ inPlayerIds: ids(8) })).courts).toHaveLength(2)
    expect(drawRound(base({ inPlayerIds: ids(7) })).courts).toHaveLength(1)
    expect(
      drawRound(base({ inPlayerIds: ids(16), levels: levelsFor(ids(16)) })).courts,
    ).toHaveLength(3)
  })

  it('names the courts in the order given', () => {
    const draw = drawRound(base({ courts: ['A', 'B'] }))
    expect(draw.courts.map((c) => c.court)).toEqual(['A', 'B'])
  })

  it('puts everyone in once, on court or sitting', () => {
    const draw = drawRound(base({ inPlayerIds: ids(11), levels: levelsFor(ids(11)) }))
    const all = [...onCourt(draw), ...draw.sitters]
    expect(all.sort()).toEqual(ids(11).sort())
    expect(draw.sitters).toHaveLength(3)
  })

  it('draws no court with fewer than four in', () => {
    const draw = drawRound(base({ inPlayerIds: ids(3) }))
    expect(draw.courts).toEqual([])
    expect(draw.sitters).toHaveLength(3)
  })
})

describe('drawRound: sit-outs', () => {
  it('sits those who have sat least first', () => {
    const players = ids(5)
    const sitCounts = { p1: 1, p2: 1, p3: 1, p4: 1, p5: 0 }
    expect(drawRound(base({ inPlayerIds: players, sitCounts })).sitters).toEqual(['p5'])
  })

  it("doesn't sit anyone two rounds running when it can be avoided", () => {
    const players = ids(5)
    const draw = drawRound(
      base({ round: 2, inPlayerIds: players, sitCounts: { p5: 0 }, satLastRound: ['p5'] }),
    )
    expect(draw.sitters).not.toContain('p5')
  })

  it('sits someone who sat last round when there is no other way', () => {
    // 6 in, one court: two sit, and only one player didn't sit last round.
    const players = ids(6)
    const draw = drawRound(
      base({
        round: 2,
        inPlayerIds: players,
        courts: ['1'],
        satLastRound: ['p1', 'p2', 'p3', 'p4', 'p5'],
      }),
    )
    expect(draw.sitters).toHaveLength(2)
    expect(draw.sitters).toContain('p6')
  })

  it('breaks sit-out ties by the seeded shuffle, recorded with the draw', () => {
    const players = ids(9)
    const one = drawRound(base({ inPlayerIds: players, levels: levelsFor(players), seed: 1 }))
    expect(one.seed).toBe(1)
    const sitters = new Set(
      [1, 2, 3, 4, 5, 6].map(
        (seed) =>
          drawRound(base({ inPlayerIds: players, levels: levelsFor(players), seed })).sitters[0],
      ),
    )
    expect(sitters.size).toBeGreaterThan(1)
  })
})

describe('drawRound: order', () => {
  it('orders round 1 by level, the strongest four on the first court', () => {
    const draw = drawRound(base())
    expect(draw.courts[0]).toEqual({ court: '1', team1: ['p1', 'p4'], team2: ['p2', 'p3'] })
    expect(draw.courts[1]).toEqual({ court: '2', team1: ['p5', 'p8'], team2: ['p6', 'p7'] })
  })

  it('counts a player with no level as the median level', () => {
    const players = ids(8)
    const levels = levelsFor(players)
    delete levels.p1 // median of p2..p8 is p5's level
    const draw = drawRound(base({ levels }))
    expect([...draw.courts[1].team1, ...draw.courts[1].team2]).toContain('p1')
  })

  it('orders later rounds by the standings, not the level', () => {
    const players = ids(8)
    const standings = [...players].reverse().map((id, i) => row(id, 20 - i))
    const draw = drawRound(base({ round: 2, standings }))
    expect(draw.courts[0]).toEqual({ court: '1', team1: ['p8', 'p5'], team2: ['p7', 'p6'] })
  })

  it('puts a player with no scored match at the field average', () => {
    const players = ids(8)
    const standings = [
      row('p1', 20),
      row('p2', 18),
      row('p3', 16),
      row('p4', 14),
      row('p5', 10),
      row('p6', 8),
      row('p7', 6),
      row('p8', null),
    ]
    // Field average of p1..p7 is 13: p8 slots in after p4.
    const order = onCourt(drawRound(base({ round: 2, inPlayerIds: players, standings })))
    const flat = [order[0], order[2], order[3], order[1], order[4], order[6], order[7], order[5]]
    expect(flat).toEqual(['p1', 'p2', 'p3', 'p4', 'p8', 'p5', 'p6', 'p7'])
  })

  it('breaks a tie in average by win share, then head to head, then level', () => {
    const players = ids(4)
    const levels = levelsFor(players)
    const tied = [row('p1', 12, 0.5), row('p2', 12, 0.5), row('p3', 12, 1), row('p4', 12, 0.5)]
    // p3 by win share; p4 beat p1 and p2 head to head; p1 and p2 never met, p1 by level.
    const draw = drawRound(
      base({
        round: 2,
        inPlayerIds: players,
        levels,
        standings: tied,
        headToHead: { 'p4:p1': 1, 'p1:p4': -1, 'p4:p2': 1, 'p2:p4': -1 },
      }),
    )
    expect(draw.courts[0]).toEqual({ court: '1', team1: ['p3', 'p2'], team2: ['p4', 'p1'] })
  })

  it('plays 1st and 4th against 2nd and 3rd', () => {
    const { team1, team2 } = drawRound(base({ inPlayerIds: ids(4) })).courts[0]
    expect(team1).toEqual(['p1', 'p4'])
    expect(team2).toEqual(['p2', 'p3'])
  })
})

describe('drawRound: deterministic', () => {
  it('gives the same draw for the same input, whatever order players come in', () => {
    const players = ids(10)
    const input = base({ inPlayerIds: players, levels: levelsFor(players) })
    const shuffled = base({ inPlayerIds: [...players].reverse(), levels: levelsFor(players) })
    expect(drawRound(input)).toEqual(drawRound(input))
    expect(drawRound(shuffled).courts).toEqual(drawRound(input).courts)
    expect(drawRound(shuffled).sitters).toEqual(drawRound(input).sitters)
  })

  it('seeds per event and round', () => {
    expect(drawSeed({ tournamentId: 't', round: 1 })).toBe(
      drawSeed({ tournamentId: 't', round: 1 }),
    )
    expect(drawSeed({ tournamentId: 't', round: 1 })).not.toBe(
      drawSeed({ tournamentId: 't', round: 2 }),
    )
  })
})
