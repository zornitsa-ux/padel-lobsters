// ─────────────────────────────────────────────────────────────────────────────
//  Single source of truth for tournament standings: Americano below,
//  Mexicano in computeMexicanoStandings (event-system C-14).
//
//  Sort order — must match what Scores.jsx displays to players:
//    1. Total game points (descending)
//    2. Matches won (descending)
//    3. Head-to-head (who beat whom more often)
//
//  Used by:
//    - eventStandings (Scores, Past events, the Home winner, the You tab)
//    - reviewScenarios (Lobster Review per-tournament ranks, unseeded: #245)
//
//  Keeping a single helper here prevents the review from claiming a rank
//  that disagrees with the Scores tab.
// ─────────────────────────────────────────────────────────────────────────────

import { isMatchScored } from './matchScored'

export interface MatchForStandings {
  tournamentId: string | number
  team1Ids: (string | number)[]
  team2Ids: (string | number)[]
  score1?: string | number | null
  score2?: string | number | null
  completed?: boolean | null
}

export interface PlayerStanding {
  id: string
  played: number
  won: number
  lost: number
  pointsFor: number
  pointsAgainst: number
  points: number
}

export interface PlayerRank {
  rank: number
  total: number
}

/**
 * Compute ranked standings for a tournament.
 *
 * @param tournamentId
 * @param matches      all matches across all tournaments
 * @param playerIds    optional list of player IDs to seed the standings (so
 *                     players who registered but didn't play still appear). If
 *                     omitted, standings are derived from the match roster alone.
 * @returns sorted best → worst.
 */
export function computeTournamentStandings(
  tournamentId: string | number,
  matches: MatchForStandings[],
  playerIds: (string | number)[] | null = null,
): PlayerStanding[] {
  const tMs = (matches || []).filter(
    (m) => String(m.tournamentId) === String(tournamentId) && isMatchScored(m),
  )
  if (tMs.length === 0) return []

  const idsFromMatches = new Set<string>()
  tMs.forEach((m) => {
    ;(m.team1Ids || []).forEach((id) => idsFromMatches.add(String(id)))
    ;(m.team2Ids || []).forEach((id) => idsFromMatches.add(String(id)))
  })
  const allIds = playerIds
    ? [...new Set([...playerIds.map(String), ...idsFromMatches])]
    : [...idsFromMatches]

  const stats: Record<string, PlayerStanding> = {}
  allIds.forEach((id) => {
    stats[id] = { id, played: 0, won: 0, lost: 0, pointsFor: 0, pointsAgainst: 0, points: 0 }
  })

  tMs.forEach((m) => {
    const s1 = parseInt(String(m.score1)) || 0
    const s2 = parseInt(String(m.score2)) || 0
    const t1Won = s1 > s2
    const t2Won = s2 > s1

    ;(m.team1Ids || []).forEach((id) => {
      const s = stats[String(id)]
      if (!s) return
      s.played++
      s.pointsFor += s1
      s.pointsAgainst += s2
      s.points += s1
      if (t1Won) s.won++
      else if (t2Won) s.lost++
    })
    ;(m.team2Ids || []).forEach((id) => {
      const s = stats[String(id)]
      if (!s) return
      s.played++
      s.pointsFor += s2
      s.pointsAgainst += s1
      s.points += s2
      if (t2Won) s.won++
      else if (t1Won) s.lost++
    })
  })

  // Head-to-head lookup for tiebreaks.
  const h2h: Record<string, number> = {}
  tMs.forEach((m) => {
    const s1 = parseInt(String(m.score1)) || 0
    const s2 = parseInt(String(m.score2)) || 0
    if (s1 === s2) return
    const winners = s1 > s2 ? m.team1Ids || [] : m.team2Ids || []
    const losers = s1 > s2 ? m.team2Ids || [] : m.team1Ids || []
    winners.forEach((w) =>
      losers.forEach((l) => {
        const key = `${w}:${l}`
        h2h[key] = (h2h[key] || 0) + 1
      }),
    )
  })

  return Object.values(stats).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points // 1. Total game points
    if (b.won !== a.won) return b.won - a.won // 2. Matches won
    const aBeatsB = h2h[`${a.id}:${b.id}`] || 0 // 3. Head-to-head
    const bBeatsA = h2h[`${b.id}:${a.id}`] || 0
    return bBeatsA - aBeatsB
  })
}

export interface MexicanoStanding extends PlayerStanding {
  /** Points per scored match; null until the player has one. */
  average: number | null
  /** Wins over matches played, a draw counting half; null until played. */
  winShare: number | null
}

const scoreOf = (v: string | number | null | undefined) => parseInt(String(v)) || 0

/**
 * Mexicano standings (event-system C-14): average points per match, then win
 * share, then head to head over the matches where the two were on opposite
 * sides. Two who never met stay tied. A player with no scored match sits last
 * until they play (EV-D20).
 */
export function computeMexicanoStandings(input: {
  tournamentId: string | number
  matches: readonly MatchForStandings[]
  playerIds?: readonly (string | number)[] | null
}): MexicanoStanding[] {
  return rankMexicano(input).standings
}

function rankMexicano({
  tournamentId,
  matches,
  playerIds = null,
}: {
  tournamentId: string | number
  matches: readonly MatchForStandings[]
  playerIds?: readonly (string | number)[] | null
}): { standings: MexicanoStanding[]; headToHead: Record<string, number> } {
  const tMs = matches.filter(
    (m) => String(m.tournamentId) === String(tournamentId) && isMatchScored(m),
  )
  if (tMs.length === 0) return { standings: [], headToHead: {} }

  const rows = new Map<string, MexicanoStanding>()
  const rowFor = (id: string) => {
    const row = rows.get(id) ?? emptyMexicanoRow(id)
    rows.set(id, row)
    return row
  }
  ;(playerIds ?? []).forEach((id) => rowFor(String(id)))

  const draws: Record<string, number> = {}
  tMs.forEach((m) => {
    const s1 = scoreOf(m.score1)
    const s2 = scoreOf(m.score2)
    const sides = [
      { ids: m.team1Ids || [], own: s1, other: s2 },
      { ids: m.team2Ids || [], own: s2, other: s1 },
    ]
    sides.forEach(({ ids, own, other }) =>
      ids.forEach((raw) => {
        const id = String(raw)
        const row = rowFor(id)
        row.played++
        row.pointsFor += own
        row.pointsAgainst += other
        row.points += own
        if (own > other) row.won++
        else if (own < other) row.lost++
        else draws[id] = (draws[id] ?? 0) + 1
      }),
    )
  })
  const h2h = mexicanoHeadToHead({ matches: tMs })

  const ranked = [...rows.values()].map((row) => ({
    ...row,
    average: row.played > 0 ? row.pointsFor / row.played : null,
    winShare: row.played > 0 ? (row.won + (draws[row.id] ?? 0) / 2) / row.played : null,
  }))
  return { standings: ranked.sort((a, b) => compareMexicano({ a, b, h2h })), headToHead: h2h }
}

/**
 * Head to head in a Mexicano, keyed `a:b`: a's wins over b minus their losses,
 * over the scored matches where the two were on opposite sides.
 */
export function mexicanoHeadToHead({
  matches,
}: {
  matches: readonly MatchForStandings[]
}): Record<string, number> {
  const h2h: Record<string, number> = {}
  matches.filter(isMatchScored).forEach((m) => {
    const margin = Math.sign(scoreOf(m.score1) - scoreOf(m.score2))
    ;(m.team1Ids || []).forEach((a) =>
      (m.team2Ids || []).forEach((b) => {
        h2h[`${a}:${b}`] = (h2h[`${a}:${b}`] ?? 0) + margin
        h2h[`${b}:${a}`] = (h2h[`${b}:${a}`] ?? 0) - margin
      }),
    )
  })
  return h2h
}

function emptyMexicanoRow(id: string): MexicanoStanding {
  return {
    id,
    played: 0,
    won: 0,
    lost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    points: 0,
    average: null,
    winShare: null,
  }
}

/**
 * Each Mexicano row's shown place (EV-D21, C-14): rows still tied after head
 * to head share one (1, 1, 3); a row with no scored match has none (EV-D20).
 * `standings` must be in C-14 order.
 */
export function sharedPlace({
  standings,
  headToHead,
}: {
  standings: readonly MexicanoStanding[]
  headToHead: Record<string, number>
}): (number | null)[] {
  // Head to head isn't transitive, so a row joins a shared place only when it
  // ties every row already on it.
  const places: (number | null)[] = []
  let groupStart = 0
  standings.forEach((row, i) => {
    const tiesGroup =
      i > 0 &&
      standings
        .slice(groupStart, i)
        .every((a) => compareMexicano({ a, b: row, h2h: headToHead }) === 0)
    if (!tiesGroup) groupStart = i
    places.push(row.average == null ? null : groupStart + 1)
  })
  return places
}

/** Mexicano standings (C-14) with each row's shown place (`sharedPlace`). */
export function placedMexicanoStandings({
  tournamentId,
  matches,
  playerIds = null,
}: {
  tournamentId: string | number
  matches: readonly MatchForStandings[]
  playerIds?: readonly (string | number)[] | null
}): (MexicanoStanding & { place: number | null })[] {
  const { standings, headToHead } = rankMexicano({ tournamentId, matches, playerIds })
  const places = sharedPlace({ standings, headToHead })
  return standings.map((row, i) => ({ ...row, place: places[i] }))
}

// Unplayed last; then average, win share, and the head-to-head balance of b
// against a (positive: b won more of their meetings).
function compareMexicano({
  a,
  b,
  h2h,
}: {
  a: MexicanoStanding
  b: MexicanoStanding
  h2h: Record<string, number>
}): number {
  if (a.average == null || b.average == null) {
    return (a.average == null ? 1 : 0) - (b.average == null ? 1 : 0)
  }
  if (b.average !== a.average) return b.average - a.average
  if (b.winShare !== a.winShare) return (b.winShare ?? 0) - (a.winShare ?? 0)
  return h2h[`${b.id}:${a.id}`] ?? 0
}
