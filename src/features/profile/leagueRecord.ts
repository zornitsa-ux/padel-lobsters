// A member's league seasons (profile-revamp C-1). Kept apart from the event
// totals (PF-D6). Pure.

import { computeGroupStandings } from '../league/domain/standings'
import type {
  League,
  LeagueMatch,
  LeagueStatus,
  LeagueTeam,
  MatchStage,
} from '../league/domain/types'

export type LeagueFurthest = MatchStage | 'champion'

export type LeagueEntry = {
  source: 'league'
  leagueId: string
  name: string
  date: string // the season's start, ISO date; '' when unknown
  status: LeagueStatus
  partnerId: string
  division: string
  group: string | null
  groupPlace: number | null
  furthest: LeagueFurthest
  won: number // every played stage
  lost: number
}

export type RecordLeague = Pick<League, 'id' | 'name' | 'status' | 'created_at' | 'starts_at'>

const seasonDate = ({ league }: { league: RecordLeague }) =>
  (league.starts_at ?? league.created_at ?? '').slice(0, 10)

// Gold and silver are separate brackets, so a team only ever climbs one.
const STAGE_ORDER: LeagueFurthest[] = [
  'group',
  'silver_semi',
  'silver_final',
  'gold_semi',
  'gold_final',
  'champion',
]

const isIn = ({ match, teamId }: { match: LeagueMatch; teamId: string }) =>
  match.team1_id === teamId || match.team2_id === teamId

// A bye (no opponent) is awarded, not played.
const played = ({ match }: { match: LeagueMatch }) =>
  match.winner_id !== null && match.team1_id !== null && match.team2_id !== null

const furthestOf = ({ teamMatches, teamId }: { teamMatches: LeagueMatch[]; teamId: string }) => {
  const reached: LeagueFurthest[] = teamMatches.map((m) =>
    m.stage === 'gold_final' && m.winner_id === teamId ? 'champion' : m.stage,
  )
  return reached.reduce<LeagueFurthest>(
    (best, stage) => (STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(best) ? stage : best),
    'group',
  )
}

// The group place once a group match is played; null before or without a group.
const groupPlaceOf = ({
  team,
  teams,
  matches,
}: {
  team: LeagueTeam
  teams: LeagueTeam[]
  matches: LeagueMatch[]
}): number | null => {
  if (team.group_label == null) return null
  const groupTeams = teams.filter(
    (t) =>
      t.league_id === team.league_id &&
      t.division === team.division &&
      t.group_label === team.group_label,
  )
  const groupIds = new Set(groupTeams.map((t) => t.id))
  const groupMatches = matches.filter(
    (m) =>
      m.league_id === team.league_id &&
      m.stage === 'group' &&
      played({ match: m }) &&
      groupIds.has(m.team1_id!) &&
      groupIds.has(m.team2_id!),
  )
  if (groupMatches.length === 0) return null
  return computeGroupStandings(groupTeams, groupMatches).find((s) => s.team.id === team.id)!.rank
}

/**
 * One entry per season the player had a team in, newest season first. W–L
 * counts every played stage, unlike `getTeamRecord` (group stage only).
 * `leagues` are those past draft (`fetchLeagueTeamsForPlayer`).
 */
export function playerLeagueRecord({
  leagues,
  teams,
  matches,
  playerId,
}: {
  leagues: readonly RecordLeague[]
  teams: readonly LeagueTeam[]
  matches: readonly LeagueMatch[]
  playerId: string
}): LeagueEntry[] {
  const newestFirst = [...leagues].sort((a, b) =>
    seasonDate({ league: b }).localeCompare(seasonDate({ league: a })),
  )
  return newestFirst.flatMap((league): LeagueEntry[] => {
    const leagueTeams = teams.filter((t) => t.league_id === league.id)
    const leagueMatches = matches.filter((m) => m.league_id === league.id)
    const team = leagueTeams.find((t) => t.player1_id === playerId || t.player2_id === playerId)
    if (!team) return []
    const teamMatches = leagueMatches.filter((match) => isIn({ match, teamId: team.id }))
    const playedMatches = teamMatches.filter((match) => played({ match }))
    const won = playedMatches.filter((m) => m.winner_id === team.id).length
    return [
      {
        source: 'league',
        leagueId: league.id,
        name: league.name,
        date: seasonDate({ league }),
        status: league.status as LeagueStatus,
        partnerId: team.player1_id === playerId ? team.player2_id : team.player1_id,
        division: team.division,
        group: team.group_label,
        groupPlace: groupPlaceOf({ team, teams: leagueTeams, matches: leagueMatches }),
        furthest: furthestOf({ teamMatches, teamId: team.id }),
        won,
        lost: playedMatches.length - won,
      },
    ]
  })
}
