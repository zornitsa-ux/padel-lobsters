import { describe, expect, it } from 'vitest'
import { ratedMatches, type SavedMatch } from './ratedMatches'

const match = (
  id: string,
  team1: string[],
  team2: string[],
  score?: [number, number],
): SavedMatch => ({
  id,
  round: Number(id.slice(1)),
  team1Ids: team1,
  team2Ids: team2,
  score1: score?.[0] ?? null,
  score2: score?.[1] ?? null,
  completed: score != null,
})

const guests = new Set(['guest'])
const isGuest = (id: string) => guests.has(id)

describe('ratedMatches (event-system Principle 5)', () => {
  it('rates who played, from the matches', () => {
    const { matches, playerIds } = ratedMatches({
      matches: [match('m1', ['a', 'b'], ['c', 'd'], [6, 4])],
      isGuest,
    })
    expect(playerIds).toEqual(['a', 'b', 'c', 'd'])
    expect(matches).toEqual([
      { matchId: 'm1', round: 1, team1: ['a', 'b'], team2: ['c', 'd'], score1: 6, score2: 4 },
    ])
  })

  it('rates a member sub, and not the no-show they replaced', () => {
    // "noshow" is registered but was replaced in every match by "sub".
    const { playerIds } = ratedMatches({
      matches: [match('m1', ['sub', 'b'], ['c', 'd'], [6, 4])],
      isGuest,
    })
    expect(playerIds).toContain('sub')
    expect(playerIds).not.toContain('noshow')
  })

  it('skips any match with a guest, and anyone who only played those', () => {
    const { matches, playerIds } = ratedMatches({
      matches: [
        match('m1', ['a', 'b'], ['c', 'd'], [6, 4]),
        match('m2', ['a', 'guest'], ['e', 'f'], [5, 5]),
      ],
      isGuest,
    })
    expect(matches.map((m) => m.matchId)).toEqual(['m1'])
    expect(playerIds).toEqual(['a', 'b', 'c', 'd'])
  })

  it('leaves out a match missing a player', () => {
    const { matches, playerIds } = ratedMatches({
      matches: [match('m1', ['a', 'b'], ['c'], [6, 4])],
      isGuest,
    })
    expect(matches).toEqual([])
    expect(playerIds).toEqual([])
  })

  it('leaves out matches without a score', () => {
    const { matches, playerIds } = ratedMatches({
      matches: [match('m1', ['a', 'b'], ['c', 'd'])],
      isGuest,
    })
    expect(matches).toEqual([])
    expect(playerIds).toEqual([])
  })

  it('leaves out a match with scores not marked completed, as the ranking does (#237)', () => {
    const half = { ...match('m1', ['a', 'b'], ['c', 'd'], [6, 4]), completed: false }
    expect(ratedMatches({ matches: [half], isGuest }).matches).toEqual([])
  })
})
