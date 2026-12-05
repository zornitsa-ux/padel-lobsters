import { useMemo } from 'react'
import { usePlayers } from '../players/usePlayers'
import { useAllMatches } from '../events/useMatches'
import { useAllRegistrations } from '../events/useRegistrations'
import { useTournaments } from '../events/useTournaments'
import { buildPlayerStats } from '../../lib/playerStats'
import YourStatsCard from './YourStatsCard'
import { isEventFinished } from '../events/eventPhase'
import { attendanceStreak, eventIdsPlayedIn } from '../events/eventParticipants'
import { firstName } from '../../lib/playerName'

export default function AccountStatsSection({ claimedId }: { claimedId: string | null }) {
  const { data: tournaments = [] } = useTournaments()
  const { data: players = [] } = usePlayers()
  const { data: allMatchesData = [] } = useAllMatches()
  const { data: allRegsData = [] } = useAllRegistrations()

  const myStats = useMemo(() => {
    if (!claimedId) return null
    const base = buildPlayerStats(claimedId, allMatchesData, tournaments, allRegsData)

    const nemesis =
      Object.entries(base.h2h)
        .filter(([, rec]) => rec.lost >= 1)
        .map(([oppId, rec]) => {
          const p = players.find((x) => x.id === oppId)
          return p ? { name: firstName({ name: p.name }), won: rec.won, lost: rec.lost } : null
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => b.lost - b.won - (a.lost - a.won))[0] || null

    const bestPartner =
      Object.entries(base.partners)
        .filter(([, rec]) => rec.wins >= 1)
        .map(([pId, rec]) => {
          const p = players.find((x) => x.id === pId)
          return p ? { name: firstName({ name: p.name }), wins: rec.wins, games: rec.games } : null
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => b.wins - a.wins)[0] || null

    const streak = attendanceStreak({
      playerId: claimedId,
      finishedEvents: tournaments.filter((t) => isEventFinished({ tournament: t })),
      registrations: allRegsData,
      playedIn: eventIdsPlayedIn({ playerId: claimedId, matches: allMatchesData }),
    })

    return {
      played: base.played,
      won: base.won,
      lost: base.lost,
      draws: base.draws,
      pts: base.points,
      pointsFor: base.pointsFor,
      pointsMatches: base.pointsMatches,
      pointsAgainst: base.pointsAgainst,
      winRate: base.winRate,
      streak,
      bestWinStreak: base.bestWinStreak,
      nemesis,
      bestPartner,
    }
  }, [claimedId, allMatchesData, tournaments, allRegsData, players])

  if (!claimedId || !myStats) return null

  return <YourStatsCard claimedId={claimedId} myStats={myStats} />
}
