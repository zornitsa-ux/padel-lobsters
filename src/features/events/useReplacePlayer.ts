import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { matchKeys } from './matchKeys'
import { registrationKeys } from './registrationKeys'
import { playerKeys } from '../players/playerKeys'
import { broadcastSchedule } from './tournamentChannel'
import { replacePlayer } from './replaceQueries'

/**
 * Replace a no-show, then refresh what it changed: the matches, the no-show
 * mark, and the roster (a guest is a new player). Broadcast is the only live
 * update for a match row's players (PLAN EV14).
 */
export function useReplacePlayer() {
  const qc = useQueryClient()
  return useCallback(
    async (args: Parameters<typeof replacePlayer>[0]) => {
      const result = await replacePlayer(args)
      if (result.status === 'replaced') {
        await Promise.all([
          qc.invalidateQueries({ queryKey: matchKeys.list(args.tournamentId) }),
          qc.invalidateQueries({ queryKey: registrationKeys.list(args.tournamentId) }),
          qc.invalidateQueries({ queryKey: playerKeys.all() }),
        ])
        broadcastSchedule({ tournamentId: args.tournamentId })
      }
      return result
    },
    [qc],
  )
}
