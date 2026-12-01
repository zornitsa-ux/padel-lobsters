import { describe, expect, it } from 'vitest'
import { replaceOptions } from './replaceOptions'
import { holdsResult } from './eventPhase'

const player = (id: string, status = 'active') => ({ id, name: id, status }) as never
const players = ['a', 'b', 'c', 'd', 'e', 'f', 'free'].map((id) => player(id))
const match = (
  round: number,
  ids: string[],
  result: Partial<{ completed: boolean; score1: number; score2: number }> = {},
) => ({
  round,
  team1Ids: ids.slice(0, 2),
  team2Ids: ids.slice(2, 4),
  completed: false,
  score1: null,
  score2: null,
  ...result,
})

describe('replaceOptions (EV14)', () => {
  const matches = [
    match(1, ['a', 'b', 'c', 'd'], { completed: true, score1: 6, score2: 4 }),
    match(2, ['a', 'c', 'e', 'f']),
    match(3, ['b', 'd', 'e', 'f'], { score1: 5 }),
  ]
  const options = replaceOptions({
    tournamentId: 't1',
    eventName: 'E',
    matches,
    players: [...players, player('gone', 'deleted')],
  })

  it('offers Replace for players in a match with no result, by the server rule', () => {
    // Round 3 has one score set: the server keeps its players (match_scored).
    expect([...options.inUnscoredMatch].sort()).toEqual(['a', 'c', 'e', 'f'])
  })

  it('offers as subs only active members free in the rounds the player out still plays', () => {
    // a still plays round 2, where c, e and f play too; b and d are free there.
    expect(options.candidatesFor('a').map((p: { id: string }) => p.id)).toEqual(['b', 'd', 'free'])
  })
})

describe('holdsResult (private.match_scored)', () => {
  it('holds once completed or either score is set', () => {
    expect(holdsResult({ completed: true })).toBe(true)
    expect(holdsResult({ score1: 3 })).toBe(true)
    expect(holdsResult({ score2: 0 })).toBe(true)
    expect(holdsResult({ completed: false, score1: null, score2: null })).toBe(false)
  })
})
