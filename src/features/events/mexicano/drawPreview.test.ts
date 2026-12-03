import { describe, expect, it } from 'vitest'
import { drawFromRound, roundFromDraw } from './drawPreview'
import type { MexicanoDraw } from './drawRound'
import { swapInRounds } from '../schedule/utils'

const draw: MexicanoDraw = {
  round: 2,
  seed: 9,
  inPlayerIds: ['a', 'b', 'c', 'd', 'e'],
  sitters: ['e'],
  courts: [{ court: '1', team1: ['a', 'd'], team2: ['b', 'c'] }],
}

describe('drawPreview', () => {
  it('shows a draw as one round and reads it back unchanged', () => {
    const round = roundFromDraw({ draw })
    expect(round.label).toBe('Round 2')
    expect(round.sitting).toEqual(['e'])
    expect(drawFromRound({ draw, round })).toEqual(draw)
  })

  it('reads back a swap with a sitter', () => {
    const [round] = swapInRounds({
      rounds: [roundFromDraw({ draw })],
      from: { roundIdx: 0, matchIdx: null, team: null, playerIdx: 0 },
      to: { roundIdx: 0, matchIdx: 0, team: 2, playerIdx: 1 },
    })
    const swapped = drawFromRound({ draw, round })
    expect(swapped.sitters).toEqual(['c'])
    expect(swapped.courts[0].team2).toEqual(['b', 'e'])
    expect(swapped.seed).toBe(9)
  })
})

describe('swapInRounds', () => {
  it('swaps two court players and leaves the input as it was', () => {
    const rounds = [roundFromDraw({ draw })]
    const [round] = swapInRounds({
      rounds,
      from: { roundIdx: 0, matchIdx: 0, team: 1, playerIdx: 0 },
      to: { roundIdx: 0, matchIdx: 0, team: 2, playerIdx: 0 },
    })
    expect(round.matches[0].team1Ids).toEqual(['b', 'd'])
    expect(round.matches[0].team2Ids).toEqual(['a', 'c'])
    expect(rounds[0].matches[0].team1Ids).toEqual(['a', 'd'])
  })
})
