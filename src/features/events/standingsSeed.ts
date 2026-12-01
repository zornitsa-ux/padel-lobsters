import type { NormalisedRegistration } from '../../lib/normalise'

/**
 * Who the final ranking lists before the matches add their players: everyone
 * registered, but not a no-show (Jon, 1 Dec, EV-D13). A sub appears from their
 * matches; someone registered who played no match, and wasn't replaced,
 * appears last with no games.
 */
export function standingsSeedIds({
  registrations,
}: {
  registrations: readonly Pick<NormalisedRegistration, 'playerId' | 'status' | 'noShowAt'>[]
}): string[] {
  return registrations
    .filter((r) => r.status === 'registered' && r.noShowAt == null)
    .map((r) => String(r.playerId))
}
