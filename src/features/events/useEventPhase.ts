import { useEffect, useMemo, useState } from 'react'
import { useMatches } from './useMatches'
import { useOscarsSessionRow } from '../oscars/useOscarsSessionRow'
import { derivePhase, toPhaseSession } from '../oscars/oscarsPhase'
import { eventPhase, isMatchScored } from './eventPhase'
import { savesPlacings } from './presets'
import { useEventTeams } from './teams/useTeams'
import type { EventPhase, PhaseTournament } from './eventPhase'
import type { OscarsPhase } from '../oscars/oscarsPhase'

/**
 * The one place a React surface learns what phase an event is in.
 *
 * Both reads are plain mount-load queries — matches are already prefetched by
 * `useEventDataLoader`, and the Oscars session is a single row. No polling and
 * no Realtime subscription; see the flat-reads pattern.
 *
 * The two phases are returned side by side but derived independently: the
 * tournament phase never reads the Oscars session and vice versa.
 *
 * `isPending` is true while the matches query is still in flight. Most callers
 * ignore it — an event surface rendering one phase early then settling is
 * harmless. Callers that take an irreversible action on the phase (redirects)
 * must wait, because a pending matches query reads as zero matches, and zero
 * matches is indistinguishable from phase `open`.
 */
export function useEventPhase(tournament: (PhaseTournament & { id: string }) | null): {
  phase: EventPhase
  oscarsPhase: OscarsPhase
  /** Some match is scored: live standings (Mexicano) show from here. */
  anyScored: boolean
  isPending: boolean
} {
  const { data: matches = [], isPending: matchesPending } = useMatches(tournament?.id)
  const { data: oscarsSession } = useOscarsSessionRow(tournament?.id)
  // King of the Court's standings are public as soon as they're saved (D-026).
  const placings = tournament != null && savesPlacings(tournament)
  const { data: teams, isPending: teamsPending } = useEventTeams({
    tournamentId: tournament?.id,
    enabled: placings,
  })
  const hasFinalStandings = Boolean(teams?.some((t) => t.finalRank != null && !t.cancelledAt))

  // Every event finishes by the clock (event-system EV-D1).
  const now = useMinuteClock({ enabled: tournament != null })

  const phase = useMemo(
    () => (tournament ? eventPhase({ tournament, matches, hasFinalStandings, now }) : 'open'),
    [tournament, matches, hasFinalStandings, now],
  )

  // react-query's `undefined` while loading is exactly derivePhase's loading
  // sentinel; `null` means the tournament has no Oscars session row.
  const oscarsPhase = derivePhase(toPhaseSession(oscarsSession), Boolean(tournament))

  // No tournament means there is nothing in flight to wait for — react-query
  // reports a disabled query as pending forever.
  return {
    phase,
    oscarsPhase,
    anyScored: matches.some(isMatchScored),
    isPending: tournament != null && (matchesPending || (placings && teamsPending)),
  }
}

// Every event's phase turns on the clock (the event day, the scheduled end),
// not only on data, so an open page re-derives it every minute.
function useMinuteClock({ enabled }: { enabled: boolean }): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [enabled])
  return now
}
