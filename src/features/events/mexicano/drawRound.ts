// The Mexicano draw (event-system C-11, DESIGN §9): who sits, then who plays
// whom, from who's in and the standings so far. Pure and deterministic per seed.

import { createRng, hashSeed } from '../../matchmaking/domain/rng'
import type { MexicanoStanding } from '../../../lib/standings'

export type MexicanoCourt = { court: string; team1: [string, string]; team2: [string, string] }

export type MexicanoDraw = {
  round: number
  seed: number
  inPlayerIds: string[]
  sitters: string[]
  courts: MexicanoCourt[]
}

export type DrawRoundInput = {
  round: number
  inPlayerIds: string[]
  courts: string[]
  levels: Record<string, number>
  standings: readonly MexicanoStanding[]
  // `a:b`: a's wins over b minus losses (mexicanoHeadToHead). Empty for round 1.
  headToHead: Record<string, number>
  sitCounts: Record<string, number>
  satLastRound: readonly string[]
  seed: number
}

export const drawSeed = ({ tournamentId, round }: { tournamentId: string; round: number }) =>
  hashSeed(`${tournamentId}:${round}`)

/** Courts a round uses: one per four players in, at most the event's courts (C-11). */
export const courtsFor = ({ courts, playersIn }: { courts: number; playersIn: number }) =>
  Math.min(courts, Math.floor(playersIn / 4))

/** The event's courts as the draw names them: 1..n (C-11). */
export const courtNames = ({ courts }: { courts: number }) =>
  Array.from({ length: courts }, (_, i) => String(i + 1))

export function drawRound(input: DrawRoundInput): MexicanoDraw {
  const inPlayerIds = [...new Set(input.inPlayerIds)]
  const shuffleRank = shuffleRanks({ ids: inPlayerIds, seed: input.seed })
  const courtCount = courtsFor({ courts: input.courts.length, playersIn: inPlayerIds.length })
  const sitters = pickSitters({
    ...input,
    inPlayerIds,
    shuffleRank,
    count: inPlayerIds.length - courtCount * 4,
  })
  const sitting = new Set(sitters)
  const order = orderPlayers({
    ...input,
    playerIds: inPlayerIds.filter((id) => !sitting.has(id)),
    shuffleRank,
  })
  return {
    round: input.round,
    seed: input.seed,
    inPlayerIds,
    sitters,
    courts: input.courts.slice(0, courtCount).map((court, i) => {
      const [a, b, c, d] = order.slice(i * 4, i * 4 + 4)
      return { court, team1: [a, d], team2: [b, c] }
    }),
  }
}

// Each player's place in a seeded shuffle; ids sorted first, so the order
// they come in doesn't change the draw.
function shuffleRanks({ ids, seed }: { ids: readonly string[]; seed: number }) {
  const shuffled = createRng(seed).shuffle([...ids].sort())
  return new Map(shuffled.map((id, i) => [id, i]))
}

// Those who have sat least; anyone who sat last round only when there's no
// other way (EV-D17).
function pickSitters({
  inPlayerIds,
  sitCounts,
  satLastRound,
  shuffleRank,
  count,
}: {
  inPlayerIds: readonly string[]
  sitCounts: Record<string, number>
  satLastRound: readonly string[]
  shuffleRank: Map<string, number>
  count: number
}): string[] {
  if (count <= 0) return []
  const satLast = new Set(satLastRound)
  const key = (id: string) => [
    satLast.has(id) ? 1 : 0,
    sitCounts[id] ?? 0,
    shuffleRank.get(id) ?? 0,
  ]
  return [...inPlayerIds].sort((a, b) => compareKeys(key(a), key(b))).slice(0, count)
}

// Strongest first. Round 1 by level (EV-D16); later rounds by the standings,
// then level, then the shuffle (EV-D18, EV-D20, EV-D21).
function orderPlayers({
  round,
  playerIds,
  levels,
  standings,
  headToHead,
  shuffleRank,
}: {
  round: number
  playerIds: readonly string[]
  levels: Record<string, number>
  standings: readonly MexicanoStanding[]
  headToHead: Record<string, number>
  shuffleRank: Map<string, number>
}): string[] {
  const level = levelOf({ levels })
  const byLevel = (a: string, b: string) =>
    level(b) - level(a) || (shuffleRank.get(a) ?? 0) - (shuffleRank.get(b) ?? 0)
  if (round <= 1) return [...playerIds].sort(byLevel)

  const form = formOf({ standings })
  // Head to head can run in a circle; starting from the shuffle keeps the
  // result independent of the order players came in.
  const shuffled = [...playerIds].sort(
    (a, b) => (shuffleRank.get(a) ?? 0) - (shuffleRank.get(b) ?? 0),
  )
  return shuffled.sort((a, b) => {
    const fa = form(a)
    const fb = form(b)
    return (
      fb.average - fa.average ||
      fb.winShare - fa.winShare ||
      (headToHead[`${b}:${a}`] ?? 0) ||
      byLevel(a, b)
    )
  })
}

// A guest has no level: they count as the median of the levels given.
function levelOf({ levels }: { levels: Record<string, number> }) {
  const values = Object.values(levels).sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  const median =
    values.length === 0 ? 0 : values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
  return (id: string) => levels[id] ?? median
}

// A player with no scored match counts as the field's average (EV-D20).
function formOf({ standings }: { standings: readonly MexicanoStanding[] }) {
  const played = standings.filter((s) => s.average != null && s.winShare != null)
  const mean = (values: number[]) =>
    values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0
  const field = {
    average: mean(played.map((s) => s.average!)),
    winShare: mean(played.map((s) => s.winShare!)),
  }
  const byId = new Map(played.map((s) => [s.id, { average: s.average!, winShare: s.winShare! }]))
  return (id: string) => byId.get(id) ?? field
}

function compareKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}
