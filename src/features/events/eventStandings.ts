import type { NormalisedRegistration } from '../../lib/normalise'
import {
  computeTournamentStandings,
  placedMexicanoStandings,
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

/**
 * A ranking row; `average` is set where the preset ranks by it (Mexicano).
 * `place` is the shown place: shared on a Mexicano tie, null for a Mexicano
 * row with no scored match (C-14).
 */
export type EventStanding = PlayerStanding &
  Partial<Pick<MexicanoStanding, 'average'>> & { place: number | null }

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
    return placedMexicanoStandings({ tournamentId, matches, playerIds })
  return computeTournamentStandings(tournamentId, [...matches], playerIds).map((row, i) => ({
    ...row,
    place: i + 1,
  }))
}

/** A player's shown place in `standings`, or null if they aren't in it or have none. */
export function placingIn({
  standings,
  playerId,
}: {
  standings: readonly EventStanding[]
  playerId: string | number
}): PlayerRank | null {
  const place = standings.find((s) => s.id === String(playerId))?.place
  return place == null ? null : { rank: place, total: standings.length }
}

/** The rows on first place: one, or more on a shared first. */
export function winnersOf<R extends EventStanding>({
  standings,
}: {
  standings: readonly R[]
}): R[] {
  return standings.filter((s) => s.place === 1)
}

/**
 * Joins each row to its player. A row whose player isn't in `players` (a
 * deleted account) is left out, as the ranking screens always have, and the
 * places close up behind it.
 */
export function withPlayers<P extends { id: string | number }>({
  standings,
  players,
}: {
  standings: readonly EventStanding[]
  players: readonly P[]
}): (EventStanding & { player: P })[] {
  const byId = new Map(players.map((p) => [String(p.id), p]))
  const kept = standings.flatMap((s) => {
    const player = byId.get(s.id)
    return player ? [{ ...s, player }] : []
  })
  return kept.map((s) => ({ ...s, place: closedUpPlace({ place: s.place, kept }) }))
}

// One more than the kept rows placed strictly above: a tie stays shared.
const closedUpPlace = ({
  place,
  kept,
}: {
  place: number | null
  kept: readonly EventStanding[]
}): number | null =>
  place == null ? null : 1 + kept.filter((k) => k.place != null && k.place < place).length
