import type { MatchResult } from '../matchmaking/domain/types'
import { isMatchScored } from './eventPhase'

/** The fields Apply ratings reads off a saved match. */
export interface SavedMatch {
  id: string | number
  round?: number | null
  team1Ids?: readonly (string | number)[] | null
  team2Ids?: readonly (string | number)[] | null
  score1?: number | null
  score2?: number | null
  completed?: boolean | null
}

/**
 * What Apply ratings reads (event-system Principle 5, EV-D11): the event's
 * scored matches, leaving out any with a guest, and the players in them. So a
 * member sub is rated, and a no-show, who played no match, isn't.
 */
export function ratedMatches({
  matches,
  isGuest,
}: {
  matches: readonly SavedMatch[]
  isGuest: (playerId: string) => boolean
}): { matches: MatchResult[]; playerIds: string[] } {
  const rated: MatchResult[] = []
  const playerIds = new Set<string>()
  for (const m of matches) {
    if (!isMatchScored(m)) continue
    const { score1, score2 } = m
    // Padel is always 2v2, so the pairs are read off positionally.
    const [t1a, t1b] = (m.team1Ids ?? []).map(String)
    const [t2a, t2b] = (m.team2Ids ?? []).map(String)
    const ids = [t1a, t1b, t2a, t2b]
    // A half-filled match can't be rated as 2v2.
    if (ids.some((id) => !id) || ids.some(isGuest)) continue
    ids.forEach((id) => playerIds.add(id))
    // `matches.round` is nullable; 1 is the column's own default.
    rated.push({
      matchId: String(m.id),
      round: m.round ?? 1,
      team1: [t1a, t1b],
      team2: [t2a, t2b],
      score1,
      score2,
    })
  }
  return { matches: rated, playerIds: [...playerIds].sort() }
}
