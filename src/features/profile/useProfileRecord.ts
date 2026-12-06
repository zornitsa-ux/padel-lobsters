import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { usePlayers } from '../players/usePlayers'
import { useTournaments } from '../events/useTournaments'
import { useAllMatches } from '../events/useMatches'
import { useAllRegistrations } from '../events/useRegistrations'
import { useTeamResultsByEvent } from '../events/kingOfCourt/useTeamResultsByEvent'
import { buildPlayerRecord, registeredUpcoming, type PlayerRecord } from './playerRecord'
import { playerLeagueRecord, type LeagueEntry } from './leagueRecord'
import { fetchLeagueTeamsForPlayer } from './leagueRecordQueries'

/** The app-wide reads a record is built from (cached, PLAN PF4–PF6 notes). */
export function useRecordInputs() {
  const { data: tournaments = [], isPending: tournamentsPending } = useTournaments()
  const { data: registrations = [], isPending: regsPending } = useAllRegistrations()
  const { data: matches = [], isPending: matchesPending } = useAllMatches()
  const { data: players = [], isPending: playersPending } = usePlayers()
  const { byEvent: teamResults, isPending: teamsPending } = useTeamResultsByEvent({
    tournaments,
    registrations,
  })
  return {
    tournaments,
    registrations,
    matches,
    players,
    teamResults,
    isPending:
      tournamentsPending || regsPending || matchesPending || playersPending || teamsPending,
  }
}

export type RecordInputs = ReturnType<typeof useRecordInputs>

/** One member's record (C-1) and upcoming events (C-3), memoised per player. */
export function usePlayerRecord({
  inputs,
  playerId,
}: {
  inputs: RecordInputs
  playerId: string | null
}): { record: PlayerRecord | null; upcoming: ReturnType<typeof registeredUpcoming> } {
  const { tournaments, registrations, matches, players, teamResults } = inputs
  return useMemo(() => {
    if (!playerId) return { record: null, upcoming: [] }
    return {
      record: buildPlayerRecord({
        playerId,
        tournaments,
        registrations,
        matches,
        teamResults,
        players,
      }),
      upcoming: registeredUpcoming({ playerId, tournaments, registrations }),
    }
  }, [playerId, tournaments, registrations, matches, teamResults, players])
}

/** A member's league seasons, fetched for the profile only. */
export function usePlayerLeagues({ playerId }: { playerId: string | null }): {
  leagues: LeagueEntry[]
  isPending: boolean
} {
  const { data, isPending } = useQuery({
    queryKey: ['profile', 'leagues', playerId],
    queryFn: () => fetchLeagueTeamsForPlayer({ playerId: playerId! }),
    enabled: Boolean(playerId),
    staleTime: 5 * 60_000,
  })
  const leagues = useMemo(
    () => (data && playerId ? playerLeagueRecord({ ...data, playerId }) : []),
    [data, playerId],
  )
  return { leagues, isPending: Boolean(playerId) && isPending }
}
