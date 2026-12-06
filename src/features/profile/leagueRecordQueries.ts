import { supabase } from '../../supabase'
import { parseLeagueMatches, parseLeagueTeams } from '../league/api/leagueSchemas'
import type { LeagueMatch, LeagueTeam } from '../league/domain/types'
import type { RecordLeague } from './leagueRecord'

export type PlayerLeagues = {
  leagues: RecordLeague[]
  teams: LeagueTeam[]
  matches: LeagueMatch[]
}

const NONE: PlayerLeagues = { leagues: [], teams: [], matches: [] }

/**
 * The seasons past draft the player had a team in, with every team and match
 * of those seasons (the group place needs the whole group). C-1.
 */
export async function fetchLeagueTeamsForPlayer({
  playerId,
}: {
  playerId: string
}): Promise<PlayerLeagues> {
  const asPlayer = (column: 'player1_id' | 'player2_id') =>
    supabase
      .from('league_teams')
      .select('league_id, leagues!inner(status)')
      .eq(column, playerId)
      .neq('leagues.status', 'draft')
  const mine = await Promise.all([asPlayer('player1_id'), asPlayer('player2_id')])
  for (const result of mine) if (result.error) throw result.error
  const leagueIds = [...new Set(mine.flatMap((r) => r.data ?? []).map((t) => t.league_id))]
  if (leagueIds.length === 0) return NONE

  const [leagues, teams, matches] = await Promise.all([
    supabase.from('leagues').select('id, name, status, created_at, starts_at').in('id', leagueIds),
    supabase.from('league_teams').select('*').in('league_id', leagueIds),
    supabase.from('league_matches').select('*').in('league_id', leagueIds),
  ])
  for (const result of [leagues, teams, matches]) if (result.error) throw result.error
  return {
    leagues: leagues.data ?? [],
    teams: parseLeagueTeams(teams.data ?? []),
    matches: parseLeagueMatches(matches.data ?? []),
  }
}
