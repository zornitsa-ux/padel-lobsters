import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../supabase'
import { useApp } from '../../context/useApp'
import { errorCode } from '../../lib/errors'

export type FirstEventRow = { player_id: string; tournament_id: string }

// PostgREST: the function isn't there yet (client live before `npm run release`).
const FUNCTION_MISSING = 'PGRST202'

/** C-5: new members registered for an event that isn't finished. Before the release, none. */
export async function fetchFirstEventPlayers(): Promise<FirstEventRow[]> {
  const { data, error } = await supabase.rpc('first_event_players')
  if (error) {
    if (errorCode(error) === FUNCTION_MISSING) return []
    throw error
  }
  return data ?? []
}

export type FirstEventPlayers = {
  isFirstTimer: (playerId: string | null | undefined) => boolean
  /** New and registered for this event. */
  isNewAt: (args: { playerId: string; tournamentId: string | null | undefined }) => boolean
  /** The events a first-timer is registered for. */
  eventIds: (playerId: string) => string[]
}

export const firstEventPlayers = ({ rows }: { rows: FirstEventRow[] }): FirstEventPlayers => {
  const byPlayer = new Map<string, string[]>()
  for (const row of rows) {
    byPlayer.set(row.player_id, [...(byPlayer.get(row.player_id) ?? []), row.tournament_id])
  }
  return {
    isFirstTimer: (playerId) => playerId != null && byPlayer.has(String(playerId)),
    isNewAt: ({ playerId, tournamentId }) =>
      tournamentId != null && (byPlayer.get(String(playerId)) ?? []).includes(tournamentId),
    eventIds: (playerId) => byPlayer.get(playerId) ?? [],
  }
}

/** The New Lobster marker (DESIGN §5), read once for signed-in members. */
export function useFirstEventPlayers(): FirstEventPlayers {
  const { session } = useApp()
  const signedIn = Boolean(session?.user?.id)
  const { data } = useQuery({
    queryKey: ['profile', 'first-event-players'],
    queryFn: fetchFirstEventPlayers,
    enabled: signedIn,
    staleTime: 5 * 60_000,
  })
  return useMemo(() => firstEventPlayers({ rows: signedIn ? (data ?? []) : [] }), [data, signedIn])
}
