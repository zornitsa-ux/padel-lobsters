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
  const tMs = scoredIn({ tournamentId, matches: matches || [] })
  if (tMs.length === 0) return []
  const h2h = headToHead({ matches: tMs })
  return tally({ matches: tMs, playerIds })
    .map(({ draws: _draws, ...row }) => row)
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points // 1. Total game points
      if (b.won !== a.won) return b.won - a.won // 2. Matches won
      return h2h[`${b.id}:${a.id}`] ?? 0 // 3. Head-to-head
    })
}

const scoreOf = (v: string | number | null | undefined) => parseInt(String(v)) || 0

const scoredIn = ({
  tournamentId,
  matches,
}: {
  tournamentId: string | number
  matches: readonly MatchForStandings[]
}) => matches.filter((m) => String(m.tournamentId) === String(tournamentId) && isMatchScored(m))

type TallyRow = PlayerStanding & { draws: number }

// One row per seeded player, then per player in the matches, in that order.
function tally({
  matches,
  playerIds,
}: {
  matches: readonly MatchForStandings[]
  playerIds?: readonly (string | number)[] | null
}): TallyRow[] {
  const rows = new Map<string, TallyRow>()
  const rowFor = (id: string) => {
    const row = rows.get(id) ?? emptyRow(id)
    rows.set(id, row)
    return row
  }
  ;(playerIds ?? []).forEach((id) => rowFor(String(id)))
  matches.forEach((m) => {
    const s1 = scoreOf(m.score1)
    const s2 = scoreOf(m.score2)
    const sides = [
      { ids: m.team1Ids || [], own: s1, other: s2 },
      { ids: m.team2Ids || [], own: s2, other: s1 },
    ]
    sides.forEach(({ ids, own, other }) =>
      ids.forEach((id) => {
        const row = rowFor(String(id))
        row.played++
        row.pointsFor += own
        row.pointsAgainst += other
        row.points += own
        if (own > other) row.won++
        else if (own < other) row.lost++
        else row.draws++
      }),
    )
  })
  return [...rows.values()]
}

function emptyRow(id: string): TallyRow {
  return { id, played: 0, won: 0, lost: 0, pointsFor: 0, pointsAgainst: 0, points: 0, draws: 0 }
}

/**
 * Head to head, keyed `a:b`: a's wins over b minus their losses, over the
 * scored matches where the two were on opposite sides.
 */
export function headToHead({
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

export interface MexicanoStanding extends PlayerStanding {
  /** Points per scored match; null until the player has one. */
  average: number | null
  /** Wins over matches played, a draw counting half; null until played. */
  winShare: number | null
}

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
  const tMs = scoredIn({ tournamentId, matches })
  if (tMs.length === 0) return { standings: [], headToHead: {} }

  const h2h = headToHead({ matches: tMs })
  const ranked = tally({ matches: tMs, playerIds }).map(({ draws, ...row }) => ({
    ...row,
    average: row.played > 0 ? row.pointsFor / row.played : null,
    winShare: row.played > 0 ? (row.won + draws / 2) / row.played : null,
  }))
  return { standings: ranked.sort((a, b) => compareMexicano({ a, b, h2h })), headToHead: h2h }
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

export type MexicanoForm = { id: string; average: number; winShare: number }

/**
 * The Mexicano ranking rule (EV-D21, C-14), for the standings and the draw:
 * average, then win share, then head to head (`h2h` from `headToHead`).
 * Negative when a ranks above b; 0 when still tied.
 */
export function compareMexicanoForm({
  a,
  b,
  h2h,
}: {
  a: MexicanoForm
  b: MexicanoForm
  h2h: Record<string, number>
}): number {
  return b.average - a.average || b.winShare - a.winShare || (h2h[`${b.id}:${a.id}`] ?? 0)
}

// Unplayed last (EV-D20); then the ranking rule.
function compareMexicano({
  a,
  b,
  h2h,
}: {
  a: MexicanoStanding
  b: MexicanoStanding
  h2h: Record<string, number>
}): number {
  if (a.average == null || a.winShare == null || b.average == null || b.winShare == null) {
    return (a.average == null ? 1 : 0) - (b.average == null ? 1 : 0)
  }
  return compareMexicanoForm({
    a: { id: a.id, average: a.average, winShare: a.winShare },
    b: { id: b.id, average: b.average, winShare: b.winShare },
    h2h,
  })
}
