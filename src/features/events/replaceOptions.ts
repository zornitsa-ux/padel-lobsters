import { holdsResult } from './eventPhase'
import type { Player } from '../../lib/normalise'

type ReplaceMatch = {
  round?: number | null
  team1Ids?: (string | number)[] | null
  team2Ids?: (string | number)[] | null
  completed?: boolean | null
  score1?: number | null
  score2?: number | null
}

const idsIn = (m: ReplaceMatch) => [...(m.team1Ids ?? []), ...(m.team2Ids ?? [])].map(String)

// Who Replace is offered for (still in a match without a result, by the
// server's rule), and who can step in: an active member in no match of the
// rounds the player out still has to play.
export function replaceOptions({
  tournamentId,
  eventName,
  matches,
  players,
}: {
  tournamentId: string
  eventName: string
  matches: ReplaceMatch[]
  players: Player[]
}) {
  const open = matches.filter((m) => !holdsResult(m))
  const inUnscoredMatch = new Set(open.flatMap(idsIn))
  const active = players.filter((p) => (p.status || 'active') === 'active')
  const candidatesFor = (playerId: string) => {
    const rounds = new Set(open.filter((m) => idsIn(m).includes(playerId)).map((m) => m.round ?? 1))
    const busy = new Set(matches.filter((m) => rounds.has(m.round ?? 1)).flatMap(idsIn))
    return active.filter((p) => p.id !== playerId && !busy.has(String(p.id)))
  }
  return { tournamentId, eventName, candidatesFor, inUnscoredMatch }
}
