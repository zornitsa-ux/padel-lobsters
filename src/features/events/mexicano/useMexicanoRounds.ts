import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { matchKeys } from '../matchKeys'
import { registrationKeys } from '../registrationKeys'
import { matchmakingKeys } from '../../matchmaking/matchmakingKeys'
import { broadcastSchedule } from '../tournamentChannel'
import { fetchMexicanoRuns, saveMexicanoRound } from './mexicanoQueries'

export function useMexicanoRuns({
  tournamentId,
  enabled,
}: {
  tournamentId: string
  enabled: boolean
}) {
  return useQuery({
    queryKey: matchmakingKeys.scheduleRuns(tournamentId),
    queryFn: () => fetchMexicanoRuns(tournamentId),
    enabled,
  })
}

// The error shows on the draw screen, so the global toast stays quiet.
export function useSaveMexicanoRound() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveMexicanoRound,
    onSuccess: (_data, { tournamentId }) => broadcastSchedule({ tournamentId }),
    // A refusal (another admin saved this round, say) refreshes the screen too.
    onSettled: (_data, _error, { tournamentId }) => {
      qc.invalidateQueries({ queryKey: matchKeys.list(tournamentId) })
      qc.invalidateQueries({ queryKey: matchmakingKeys.scheduleRuns(tournamentId) })
      // Round 1 marks who was left out a no-show (EV-D24).
      qc.invalidateQueries({ queryKey: registrationKeys.list(tournamentId) })
    },
    meta: { suppressErrorToast: true },
  })
}
