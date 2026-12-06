import { useMemo } from 'react'
import type { Player } from '../../lib/normalise'

export type PlayersById = Map<string, Player>

export function usePlayersById({ players }: { players: readonly Player[] }): PlayersById {
  return useMemo(() => new Map(players.map((p) => [String(p.id), p])), [players])
}
