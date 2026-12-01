import { isGuestPlayer } from '../players/playerSelectors'
import type { NormalisedRegistration } from '../../lib/normalise'

type ParticipantRegistration = Pick<NormalisedRegistration, 'playerId' | 'status' | 'noShowAt'>
/** Registered and not a no-show: the registration side of who took part. */
const cameAsRegistered = (r: ParticipantRegistration) =>
  r.status === 'registered' && r.noShowAt == null

type ParticipantMatch = {
  team1Ids?: readonly (string | number)[] | null
  team2Ids?: readonly (string | number)[] | null
}

const matchPlayerIds = (m: ParticipantMatch): string[] =>
  [...(m.team1Ids ?? []), ...(m.team2Ids ?? [])].map(String)

/**
 * Who took part in an event (C-15, EV-D22): registered and not a no-show,
 * plus every member in its matches, so a sub counts and the player they
 * replaced doesn't. Guests are always out. Ids missing from `players` are
 * left out, as the database's `private.event_participants` joins players.
 */
export function eventParticipantIds({
  registrations,
  matches,
  players,
}: {
  registrations: readonly ParticipantRegistration[]
  matches: readonly ParticipantMatch[]
  players: readonly { id: string | number; status?: string | null }[]
}): string[] {
  const byId = new Map(players.map((p) => [String(p.id), p]))
  const ids = new Set([
    ...registrations.filter(cameAsRegistered).map((r) => String(r.playerId)),
    ...matches.flatMap(matchPlayerIds),
  ])
  return [...ids].filter((id) => {
    const player = byId.get(id)
    return player != null && !isGuestPlayer(player)
  })
}

/**
 * How many finished events in a row, newest first, the player took part in
 * (C-15): a no-show night breaks the run, a night as a member sub counts.
 * `playedIn` is the events the player has a match in.
 */
export function attendanceStreak({
  playerId,
  finishedEvents,
  registrations,
  playedIn,
}: {
  playerId: string
  finishedEvents: readonly { id: string; date?: string | null }[]
  registrations: readonly (ParticipantRegistration & { tournamentId: string })[]
  playedIn: ReadonlySet<string>
}): number {
  const registeredAndCame = new Set(
    registrations
      .filter((r) => String(r.playerId) === playerId && cameAsRegistered(r))
      .map((r) => r.tournamentId),
  )
  const newestFirst = [...finishedEvents].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id),
  )
  const firstMissed = newestFirst.findIndex(
    (t) => !registeredAndCame.has(t.id) && !playedIn.has(t.id),
  )
  return firstMissed === -1 ? newestFirst.length : firstMissed
}

/** The events a player has a match in, from loaded matches. */
export function eventIdsPlayedIn({
  playerId,
  matches,
}: {
  playerId: string
  matches: readonly (ParticipantMatch & { tournamentId: string })[]
}): Set<string> {
  return new Set(
    matches.filter((m) => matchPlayerIds(m).includes(playerId)).map((m) => m.tournamentId),
  )
}
