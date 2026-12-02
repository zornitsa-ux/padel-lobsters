import type { NormalisedRegistration } from '../../lib/normalise'
import {
  computeMexicanoStandings,
  computeTournamentStandings,
  type MatchForStandings,
  type MexicanoStanding,
  type PlayerRank,
  type PlayerStanding,
} from '../../lib/standings'
import { ranksByAverage } from './presets'

type SeedRegistration = Pick<NormalisedRegistration, 'playerId' | 'status' | 'noShowAt'>

/**
 * Who the final ranking lists before the matches add their players: everyone
 * registered, but not a no-show (Jon, 1 Dec, EV-D13). A sub appears from their
 * matches; someone registered who played no match, and wasn't replaced,
 * appears last with no games.
 */
export function standingsSeedIds({
  registrations,
}: {
  registrations: readonly SeedRegistration[]
}): string[] {
  return registrations
    .filter((r) => r.status === 'registered' && r.noShowAt == null)
    .map((r) => String(r.playerId))
}

/** A ranking row; `average` is set where the preset ranks by it (Mexicano). */
export type EventStanding = PlayerStanding & Partial<Pick<MexicanoStanding, 'average'>>

/**
 * The event's final ranking (EV-D13), best first, by the preset's rule (C-14).
 * The one ranking every screen shows: Scores, Past events, the Home winner and
 * the You tab's placing.
 */
export function eventStandings({
  tournamentId,
  format,
  matches,
  registrations,
}: {
  tournamentId: string | number
  format: string | null | undefined
  matches: readonly MatchForStandings[]
  registrations: readonly SeedRegistration[]
}): EventStanding[] {
  const playerIds = standingsSeedIds({ registrations })
  if (ranksByAverage({ format }))
    return computeMexicanoStandings({ tournamentId, matches, playerIds })
  return computeTournamentStandings(tournamentId, [...matches], playerIds)
}

/** A player's place in `standings`, or null if they aren't in it. */
export function placingIn({
  standings,
  playerId,
}: {
  standings: readonly EventStanding[]
  playerId: string | number
}): PlayerRank | null {
  const pos = standings.findIndex((s) => s.id === String(playerId))
  return pos >= 0 ? { rank: pos + 1, total: standings.length } : null
}

/**
 * Joins each row to its player. A row whose player isn't in `players` (a
 * deleted account) is left out, as the ranking screens always have.
 */
export function withPlayers<P extends { id: string | number }>({
  standings,
  players,
}: {
  standings: readonly EventStanding[]
  players: readonly P[]
}): (EventStanding & { player: P })[] {
  const byId = new Map(players.map((p) => [String(p.id), p]))
  return standings.flatMap((s) => {
    const player = byId.get(s.id)
    return player ? [{ ...s, player }] : []
  })
}
