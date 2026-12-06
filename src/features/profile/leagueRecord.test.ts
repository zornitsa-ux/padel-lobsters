import { describe, expect, it, vi, beforeEach } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'
import type { LeagueMatch, LeagueTeam, MatchStage } from '../league/domain/types'

const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('../../supabase', () => mockSupabase({ from }))

import { playerLeagueRecord, type RecordLeague } from './leagueRecord'
import { fetchLeagueTeamsForPlayer } from './leagueRecordQueries'

// ─── Invented data ───────────────────────────────────────────────────────────

const team = (
  id: string,
  players: [string, string],
  over: Partial<LeagueTeam> = {},
): LeagueTeam => ({
  id,
  league_id: 'l2',
  division: 'mens',
  player1_id: players[0],
  player2_id: players[1],
  team_name: null,
  team_song: null,
  spirit_animal: null,
  experience_level: 'intermediate',
  preferred_play_times: null,
  group_label: 'A',
  created_at: '',
  ...over,
})

let seq = 0
const game = (
  stage: MatchStage,
  team1_id: string,
  team2_id: string | null,
  winner_id: string | null,
  league_id = 'l2',
): LeagueMatch => ({
  id: `g${++seq}`,
  league_id,
  division: 'mens',
  stage,
  team1_id,
  team2_id,
  winner_id,
  set_scores: null,
  played_on: null,
  location: null,
  created_at: '',
})

const LEAGUES: RecordLeague[] = [
  { id: 'l1', name: 'Spring', status: 'completed', created_at: '2026-03-01', starts_at: null },
  {
    id: 'l2',
    name: 'Autumn',
    status: 'knockout',
    created_at: '2026-01-01',
    starts_at: '2026-09-01T18:00:00Z',
  },
]

// Group A: mine (me + ann) beats x, loses to y; y beats x. Mine is second.
const TEAMS = [
  team('mine', ['me', 'ann']),
  team('x', ['bob', 'cat']),
  team('y', ['dan', 'eve']),
  team('b1', ['fay', 'gus'], { group_label: 'B' }),
  team('old', ['hal', 'me'], { league_id: 'l1', group_label: null }),
]

const GROUP = [
  game('group', 'mine', 'x', 'mine'),
  game('group', 'y', 'mine', 'y'),
  game('group', 'y', 'x', 'y'),
]

const record = (matches: LeagueMatch[]) =>
  playerLeagueRecord({ leagues: LEAGUES, teams: TEAMS, matches, playerId: 'me' })

describe('playerLeagueRecord', () => {
  it('gives one entry per season, newest first, with the partner', () => {
    const entries = record(GROUP)
    expect(entries.map((e) => [e.leagueId, e.name, e.partnerId])).toEqual([
      ['l2', 'Autumn', 'ann'],
      ['l1', 'Spring', 'hal'],
    ])
  })

  it('dates each season by its start, else its creation, with its status', () => {
    expect(record(GROUP).map((e) => [e.date, e.status])).toEqual([
      ['2026-09-01', 'knockout'],
      ['2026-03-01', 'completed'],
    ])
  })

  it('places the team in its group, from played group matches only', () => {
    const [autumn] = record([...GROUP, game('group', 'x', 'old', 'old', 'l1')])
    expect(autumn).toMatchObject({
      source: 'league',
      division: 'mens',
      group: 'A',
      groupPlace: 2,
      furthest: 'group',
      won: 1,
      lost: 1,
    })
  })

  it('has no group place before a group match is played, or without a group', () => {
    const [autumn, spring] = record([game('group', 'mine', 'x', null)])
    expect(autumn.groupPlace).toBeNull()
    expect(spring.group).toBeNull()
    expect(spring.groupPlace).toBeNull()
  })

  it('counts W–L over every played stage and reaches the champion', () => {
    const run = [
      ...GROUP,
      game('gold_semi', 'mine', 'b1', 'mine'),
      game('gold_final', 'y', 'mine', 'mine'),
    ]
    expect(record(run)[0]).toMatchObject({ furthest: 'champion', won: 3, lost: 1, groupPlace: 2 })
  })

  it('stops at the final when the final is lost', () => {
    const run = [
      ...GROUP,
      game('gold_semi', 'mine', 'b1', 'mine'),
      game('gold_final', 'y', 'mine', 'y'),
    ]
    expect(record(run)[0]).toMatchObject({ furthest: 'gold_final', won: 2, lost: 2 })
  })

  it('reaches the silver semi on a bye without counting it as a win', () => {
    const run = [...GROUP, game('silver_semi', 'mine', null, 'mine')]
    expect(record(run)[0]).toMatchObject({ furthest: 'silver_semi', won: 1, lost: 1 })
  })

  it('reaches a final scheduled but not played yet', () => {
    const run = [
      ...GROUP,
      game('silver_semi', 'mine', 'b1', 'mine'),
      game('silver_final', 'mine', 'y', null),
    ]
    expect(record(run)[0]).toMatchObject({ furthest: 'silver_final', won: 2, lost: 1 })
  })

  it('stops at the silver final when the silver final is won (no silver winner)', () => {
    const run = [
      ...GROUP,
      game('silver_semi', 'mine', 'b1', 'mine'),
      game('silver_final', 'mine', 'y', 'mine'),
    ]
    expect(record(run)[0]).toMatchObject({ furthest: 'silver_final', won: 3, lost: 1 })
  })

  it('is empty for a player with no team', () => {
    expect(
      playerLeagueRecord({ leagues: LEAGUES, teams: TEAMS, matches: GROUP, playerId: 'zed' }),
    ).toEqual([])
  })
})

// ─── The read ────────────────────────────────────────────────────────────────

type Call = { table: string; filters: unknown[][] }

const respond = (calls: Call[], rows: Record<string, unknown[]>) => {
  from.mockImplementation((table: string) => {
    const call: Call = { table, filters: [] }
    calls.push(call)
    const result = {
      data: rows[`${table}:${calls.filter((c) => c.table === table).length}`] ?? rows[table] ?? [],
      error: null,
    }
    const builder = {
      select: (...args: unknown[]) => (call.filters.push(['select', ...args]), builder),
      eq: (...args: unknown[]) => (call.filters.push(['eq', ...args]), builder),
      neq: (...args: unknown[]) => (call.filters.push(['neq', ...args]), builder),
      in: (...args: unknown[]) => (call.filters.push(['in', ...args]), builder),
      then: (resolve: (r: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    }
    return builder
  })
}

describe('fetchLeagueTeamsForPlayer', () => {
  beforeEach(() => from.mockReset())

  it('reads the seasons past draft the player is in, then all their teams and matches', async () => {
    const calls: Call[] = []
    respond(calls, {
      'league_teams:1': [{ league_id: 'l2' }],
      'league_teams:2': [{ league_id: 'l2' }, { league_id: 'l1' }],
      leagues: LEAGUES,
      'league_teams:3': TEAMS,
      league_matches: GROUP,
    })
    const result = await fetchLeagueTeamsForPlayer({ playerId: 'me' })

    const [as1, as2] = calls
    expect(as1.filters).toContainEqual(['eq', 'player1_id', 'me'])
    expect(as2.filters).toContainEqual(['eq', 'player2_id', 'me'])
    for (const c of [as1, as2]) expect(c.filters).toContainEqual(['neq', 'leagues.status', 'draft'])
    for (const c of calls.slice(2)) {
      expect(c.filters.find((f) => f[0] === 'in')?.[2]).toEqual(['l2', 'l1'])
    }
    expect(result.leagues).toEqual(LEAGUES)
    expect(result.teams.map((t) => t.id)).toEqual(TEAMS.map((t) => t.id))
    expect(result.matches).toHaveLength(GROUP.length)
  })

  it('stops after the first read when the player has no season', async () => {
    const calls: Call[] = []
    respond(calls, {})
    expect(await fetchLeagueTeamsForPlayer({ playerId: 'me' })).toEqual({
      leagues: [],
      teams: [],
      matches: [],
    })
    expect(calls).toHaveLength(2)
  })
})
