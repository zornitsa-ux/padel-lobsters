import { describe, expect, it } from 'vitest'
import { drawFromRound, drawRoster, roundFromDraw } from './drawPreview'
import validateSchedule from '../validateSchedule'
import type { SchedulePlayer } from '../schedule/types'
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

describe('drawRoster (G4)', () => {
  // f is registered but ticked out; e is a sub with no registration.
  const registered = ['a', 'b', 'c', 'd', 'f'].map((id) => ({ id, name: id.toUpperCase() }))
  const playerById = new Map(registered.map((p) => [p.id, p]))

  it('checks a swapped drawn round against its in-list, not the registrations', () => {
    const [round] = swapInRounds({
      rounds: [roundFromDraw({ draw })],
      from: { roundIdx: 0, matchIdx: null, team: null, playerIdx: 0 },
      to: { roundIdx: 0, matchIdx: 0, team: 2, playerIdx: 1 },
    })
    const errors = (players: SchedulePlayer[]) =>
      validateSchedule([round], players)
        .filter((w) => w.severity === 'error')
        .map((w) => w.type)

    expect(errors(registered)).toEqual(
      expect.arrayContaining(['round-missing-players', 'round-foreign-players']),
    )
    expect(errors(drawRoster({ draw, playerById }))).toEqual([])
  })

  it('still catches a player twice in the round', () => {
    const round = roundFromDraw({
      draw: { ...draw, courts: [{ court: '1', team1: ['a', 'a'], team2: ['b', 'c'] }] },
    })
    const types = validateSchedule([round], drawRoster({ draw, playerById })).map((w) => w.type)
    expect(types).toContain('round-duplicate-players')
  })
})
