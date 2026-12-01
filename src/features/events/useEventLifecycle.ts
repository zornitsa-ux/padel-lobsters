import { useMemo, useState } from 'react'
import { usePlayers } from '../players/usePlayers'
import { useMatches } from './useMatches'
import { useUpdateTournament } from './useTournaments'
import {
  buildRatingUpdatePayload,
  isRatingsAlreadyAppliedError,
} from '../matchmaking/domain/rating/applyPayload'
import { initialRating } from '../matchmaking/domain/rating/model'
import {
  useApplyTournamentRatings,
  useMmRatings,
  useRatingReviewQueue,
  useReviewRatingEvent,
} from '../matchmaking/useMatchmaking'
import { errorMessage } from '../../lib/errors'
import { ratingsOn } from './presets'
import { ratedMatches } from './ratedMatches'
import { isGuestPlayer } from '../players/playerSelectors'
import type { RatingReviewProps } from '../matchmaking/ui/RatingReview'
import type { NormalisedTournament } from '../../lib/normalise'

/**
 * The event's lifecycle writes, in one place: apply ratings, reveal, publish raffle
 * winners, and the flagged-rating review queue.
 *
 * Lifted out of Schedule.tsx so the run-of-show owns them and there is exactly
 * one completion control in the app — the Info tab's second "Mark Tournament as
 * Complete" button wrote `status` without applying ratings, and because
 * Schedule's correct Finish was gated on `!isTournamentCompleted`, using the
 * wrong one made the right one disappear and stranded that event's learned
 * ratings silently.
 *
 * Apply ratings reads its players and matches from the schedule (event-system
 * EV13), not the registrations.
 */
export function useEventLifecycle({ tournament }: { tournament: NormalisedTournament }) {
  const updateTournament = useUpdateTournament().mutateAsync
  const { data: players = [], refetch: refetchPlayers } = usePlayers()
  const { data: savedMatches = [] } = useMatches(tournament.id)
  // King of the Court has no ratings or Finish (D-009, D-026); the run of show
  // still mounts this hook there for the raffle, so skip the rating queries.
  const appliesRatings = ratingsOn(tournament)

  // The learned prior comes from the admin-only RPC, not the roster: mm_* is
  // excluded from players_public (DESIGN §5), so reading it off `players` would
  // always be null and every event would re-seed from playtomic_level.
  const { data: mmRatings } = useMmRatings({ enabled: appliesRatings })
  // Re-derived on mount rather than relying on post-Finish component state:
  // a flagged rating_events row (flagged=true, review_status=null) stays
  // unresolved until an admin acts on it, so it must stay reachable across a
  // navigate-away or refresh, not just for the session that created it.
  const { data: reviewQueueAll } = useRatingReviewQueue({ enabled: appliesRatings })
  const reviewQueue = useMemo(
    () => (reviewQueueAll || []).filter((e) => e.tournament_id === String(tournament.id)),
    [reviewQueueAll, tournament.id],
  )
  const playerNamesById = useMemo(
    () => Object.fromEntries(players.map((p) => [String(p.id), p.name])),
    [players],
  )

  const applyRatingsMutation = useApplyTournamentRatings()
  const reviewMutation = useReviewRatingEvent()

  // Count of adjustments auto-applied without review on THIS Apply ratings.
  // Session-only (unlike the queue, this has no persisted source to re-derive
  // from post-refresh), so it's null except right after a same-session Apply ratings.
  const [appliedCount, setAppliedCount] = useState<number | null>(null)
  const [busy, setBusy] = useState<null | 'apply_ratings' | 'reveal' | 'publish'>(null)
  const [error, setError] = useState('')

  // Priors are the ratings used to generate — the learned mm_* when the engine
  // has seen the player, else the playtomic-level prior — read from the same
  // admin RPC that seeded the roster so the chain compounds instead of
  // restarting each event. Applied BEFORE marking completed so a failure leaves
  // the tournament finishable again.
  const applyRatings = async () => {
    // The roster, not the registrations: a sub plays without one (EV-D11).
    // Read fresh, since a sub or guest can be added after this page loaded.
    const { data: roster, error: rosterError } = await refetchPlayers()
    if (!roster) throw rosterError ?? new Error('Could not load the players.')
    const playerById = new Map(roster.map((p) => [String(p.id), p]))
    // Players and matches come from the schedule (Principle 5): a member sub
    // is rated, a no-show isn't, and a match with a guest never counts.
    const rated = ratedMatches({
      matches: savedMatches || [],
      isGuest: (id) => isGuestPlayer(playerById.get(id) ?? {}),
    })
    const ratingPlayers = rated.playerIds.map((id) => {
      const p = playerById.get(id)
      if (!p) throw new Error(`player ${id} is in a match but not on the roster`)
      const learned = mmRatings?.[id]
      const prior = learned ?? initialRating({ playtomicLevel: p.playtomicLevel })
      return {
        playerId: id,
        mu: prior.mu,
        sigma: prior.sigma,
        playtomicLevel: p.playtomicLevel,
        previousDeltas: [],
      }
    })
    const payload = buildRatingUpdatePayload({
      tournamentId: String(tournament.id),
      players: ratingPlayers,
      matches: rated.matches,
    })
    await applyRatingsMutation.mutateAsync(payload)
    // Only set once persisted: on a retry after the RPC's double-apply guard
    // rejects a repeat call, this freshly-recomputed payload no longer
    // matches what was actually written the first time, so it must not
    // overwrite the "auto-applied" count with a number that never landed.
    setAppliedCount(payload.updates.filter((u) => !u.flagged).length)
  }

  const applyRatingsAndLock = async () => {
    setBusy('apply_ratings')
    setError('')
    try {
      try {
        await applyRatings()
      } catch (err) {
        // A prior Finish click can have applied ratings successfully and
        // then failed on the status update below — the RPC's double-apply
        // guard then rejects every retry's apply step, permanently
        // blocking completion even though there's nothing left to apply.
        // Treat "already applied" as done and proceed to mark completed;
        // any other error still aborts (caught below).
        if (!isRatingsAlreadyAppliedError(err)) throw err
      }
      await updateTournament({
        id: tournament.id,
        data: { status: 'completed', completedAt: new Date().toISOString() },
      })
      return true
    } catch (err) {
      setError(errorMessage(err, 'Could not apply ratings.'))
      return false
    } finally {
      setBusy(null)
    }
  }

  // D-029: independent of rating review — an admin can reveal before, after,
  // or interleaved with resolving flagged ratings.
  const revealResults = async () => {
    setBusy('reveal')
    setError('')
    try {
      await updateTournament({
        id: tournament.id,
        data: { resultsSharedAt: new Date().toISOString() },
      })
      return true
    } catch (err) {
      setError(errorMessage(err, 'Could not reveal results.'))
      return false
    } finally {
      setBusy(null)
    }
  }

  const publishRaffleWinners = async () => {
    setBusy('publish')
    setError('')
    try {
      await updateTournament({
        id: tournament.id,
        data: { rafflePublishedAt: new Date().toISOString() },
      })
      return true
    } catch (err) {
      setError(errorMessage(err, 'Could not publish raffle winners.'))
      return false
    } finally {
      setBusy(null)
    }
  }

  const reviewRating: RatingReviewProps['onReview'] = async ({ eventId, action, delta }) => {
    try {
      await reviewMutation.mutateAsync({ eventId, action, delta })
    } catch (err) {
      setError(errorMessage(err, 'Could not record review.'))
    }
  }

  return {
    applyRatingsAndLock,
    revealResults,
    publishRaffleWinners,
    reviewRating,
    reviewing: reviewMutation.isPending,
    reviewQueue,
    playerNamesById,
    appliedCount,
    busy,
    error,
    setError,
  }
}
