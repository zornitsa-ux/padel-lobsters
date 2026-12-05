import { describe, expect, it } from 'vitest'
import { nextDraw } from './nextDraw'
import type { MexicanoDraw } from './drawRound'

const reg = (playerId: string, over: { status?: string; noShowAt?: string | null } = {}) => ({
  playerId,
  status: 'registered',
  noShowAt: null,
  ...over,
})

const run1: MexicanoDraw = {
  round: 1,
  seed: 1,
  inPlayerIds: ['a', 'b', 'c', 'd', 'e'],
  sitters: ['e'],
  courts: [{ court: '1', team1: ['a', 'd'], team2: ['b', 'c'] }],
}

const scored = { score1: 14, score2: 10, completed: true }

describe('nextDraw', () => {
  it('starts round 1 from everyone registered and not a no-show', () => {
    const next = nextDraw({
      runs: [],
      matches: [],
      registrations: [
        reg('a'),
        reg('b'),
        reg('c', { noShowAt: '2026-12-01' }),
        reg('d', { status: 'cancelled' }),
      ],
    })
    expect(next.round).toBe(1)
    expect(next.defaultIn).toEqual(['a', 'b'])
    expect(next.candidates).toEqual(['a', 'b', 'c'])
    expect(next.lastRoundUnscored).toBe(false)
  })

  it("takes round N's list from the last run, with its sit-outs", () => {
    const next = nextDraw({
      runs: [run1],
      matches: [{ round: 1, court: '1', team1Ids: ['a', 'd'], team2Ids: ['b', 'c'], ...scored }],
      registrations: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => reg(id)),
    })
    expect(next.round).toBe(2)
    expect(next.defaultIn).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(next.candidates).toContain('f')
    expect(next.sitCounts).toEqual({ e: 1 })
    expect(next.satLastRound).toEqual(['e'])
  })

  it('swaps a player Replace took out for whoever took their place', () => {
    const next = nextDraw({
      runs: [run1],
      matches: [{ round: 1, court: '1', team1Ids: ['a', 'sub'], team2Ids: ['b', 'c'], ...scored }],
      registrations: ['a', 'b', 'c', 'd', 'e'].map((id) => reg(id)),
    })
    expect(next.defaultIn).toEqual(['a', 'b', 'c', 'sub', 'e'])
    expect(next.candidates).toContain('d')
  })

  it("says when the last round isn't scored yet", () => {
    const next = nextDraw({
      runs: [run1],
      matches: [{ round: 1, court: '1', team1Ids: ['a', 'd'], team2Ids: ['b', 'c'], score1: 3 }],
      registrations: [],
    })
    expect(next.lastRoundUnscored).toBe(true)
  })

  it('adds up sit-outs over every run', () => {
    const run2: MexicanoDraw = { ...run1, round: 2, sitters: ['a'] }
    const run3: MexicanoDraw = { ...run1, round: 3, sitters: ['e'] }
    const next = nextDraw({
      runs: [run1, run2, run3],
      matches: [1, 2, 3].map((round) => ({
        round,
        court: '1',
        team1Ids: [],
        team2Ids: [],
        ...scored,
      })),
      registrations: [],
    })
    expect(next.sitCounts).toEqual({ e: 2, a: 1 })
    expect(next.satLastRound).toEqual(['e'])
  })

  it("doesn't count a sitter brought in by Replace as having sat (G3)", () => {
    // e sat round 1, then came in for d by Replace.
    const next = nextDraw({
      runs: [run1],
      matches: [{ round: 1, court: '1', team1Ids: ['a', 'e'], team2Ids: ['b', 'c'], ...scored }],
      registrations: ['a', 'b', 'c', 'd', 'e'].map((id) => reg(id)),
    })
    expect(next.sitCounts).toEqual({})
    expect(next.satLastRound).toEqual([])
  })
})
