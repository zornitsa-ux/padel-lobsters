import { describe, expect, it } from 'vitest'
import {
  buildPlayerRecord,
  eventCounts,
  finishedEventMatches,
  partnerRecords,
  publicRecord,
  seasonSummary,
  sharedWith,
  registeredUpcoming,
  type RecordMatch,
  type RecordRegistration,
  type RecordTournament,
} from './playerRecord'
import { buildPlayerStats } from '../../lib/playerStats'
import type { LeagueEntry } from './leagueRecord'
import type { TeamResultsByEvent } from '../events/kingOfCourt/kotcPlayer'

// ─── Invented data ───────────────────────────────────────────────────────────

const NOW = new Date('2026-12-06T12:00:00')

const event = (over: Partial<RecordTournament> & { id: string }): RecordTournament => ({
  name: `Event ${over.id}`,
  date: '2026-11-01',
  time: '19:00',
  duration: 120,
  status: 'upcoming',
  format: 'lobster_matching',
  resultsSharedAt: '2026-11-02T10:00:00Z',
  ...over,
})

const reg = (tournamentId: string, playerId: string, over: Partial<RecordRegistration> = {}) => ({
  tournamentId,
  playerId,
  status: 'registered',
  noShowAt: null,
  ...over,
})

const match = (
  tournamentId: string,
  team1Ids: string[],
  team2Ids: string[],
  score1: number | null,
  score2: number | null,
): RecordMatch => ({ tournamentId, team1Ids, team2Ids, score1, score2, completed: true })

const PLAYERS = [
  { id: 'me', status: 'active' },
  { id: 'ann', status: 'active' },
  { id: 'bob', status: 'active' },
  { id: 'cat', status: 'active' },
  { id: 'dan', status: 'active' },
  { id: 'gone', status: 'deleted' },
  { id: 'guest', status: 'guest' },
]

const NO_TEAMS: TeamResultsByEvent = new Map()

const record = (input: {
  tournaments: RecordTournament[]
  registrations?: RecordRegistration[]
  matches?: RecordMatch[]
  teamResults?: TeamResultsByEvent
  playerId?: string
}) =>
  buildPlayerRecord({
    playerId: input.playerId ?? 'me',
    tournaments: input.tournaments,
    registrations: input.registrations ?? [],
    matches: input.matches ?? [],
    teamResults: input.teamResults ?? NO_TEAMS,
    players: PLAYERS,
    now: NOW,
  })

const four = (id: string) => ['me', 'ann', 'bob', 'cat'].map((p) => reg(id, p))

// ─── C-1: every preset ───────────────────────────────────────────────────────

describe('buildPlayerRecord — Americano', () => {
  const t = event({ id: 'a1' })
  const matches = [
    match('a1', ['me', 'ann'], ['bob', 'cat'], 15, 9),
    match('a1', ['me', 'bob'], ['ann', 'cat'], 10, 14),
  ]

  // Points: ann 29, me 25, cat 23, bob 19.
  it('places the player once results are shared, with W–L and games', () => {
    const [entry] = record({ tournaments: [t], registrations: four('a1'), matches }).events
    expect(entry).toMatchObject({
      source: 'event',
      eventId: 'a1',
      presetId: 'americano',
      result: { kind: 'placed', place: 2, of: 4, won: 1, lost: 1, draws: 0 },
      games: { for: 25, against: 23 },
    })
  })

  it('shows played, with W–L, while the results are withheld', () => {
    const hidden = { ...t, resultsSharedAt: null }
    const [entry] = record({ tournaments: [hidden], registrations: four('a1'), matches }).events
    expect(entry.result).toEqual({ kind: 'played', won: 1, lost: 1, draws: 0 })
    expect(entry.games).toEqual({ for: 25, against: 23 })
  })

  // Points: cat 53, gone/purged 30, ann 29, me 25, bob 19.
  it('ranks as Scores does: a deleted account counts, a purged one closes up', () => {
    const above = (id: string) => ({
      registrations: [...four('a1'), reg('a1', id)],
      matches: [...matches, match('a1', [id, 'cat'], ['ann', 'bob'], 30, 0)],
    })
    const [deleted] = record({ tournaments: [t], ...above('gone') }).events
    expect(deleted.result).toMatchObject({ kind: 'placed', place: 4, of: 5 })
    const [purged] = record({ tournaments: [t], ...above('purged') }).events
    expect(purged.result).toMatchObject({ kind: 'placed', place: 3, of: 4 })
  })

  it('reads scores stored as text as the standings do', () => {
    const text = {
      ...match('a1', ['me', 'ann'], ['bob', 'cat'], null, null),
      score1: '15',
      score2: '9',
    }
    const [entry] = record({ tournaments: [t], registrations: four('a1'), matches: [text] }).events
    expect(entry.result).toMatchObject({ won: 1, lost: 0 })
    expect(entry.games).toEqual({ for: 15, against: 9 })
  })

  it('leaves out a match marked completed without both scores', () => {
    const half = { ...match('a1', ['me', 'ann'], ['bob', 'cat'], 6, null) }
    const [entry] = record({ tournaments: [t], registrations: four('a1'), matches: [half] }).events
    expect(entry.result).toMatchObject({ won: 0, lost: 0, draws: 0 })
  })

  it('lists partners and opponents by matches, members only', () => {
    const withGone = [...matches, match('a1', ['me', 'gone'], ['ann', 'guest'], 12, 3)]
    const regs = [...four('a1'), reg('a1', 'gone')]
    const [entry] = record({ tournaments: [t], registrations: regs, matches: withGone }).events
    expect(entry.playedWith).toEqual(
      expect.arrayContaining([
        { playerId: 'cat', as: 'opponent', matches: 2 },
        { playerId: 'ann', as: 'opponent', matches: 2 },
        { playerId: 'ann', as: 'partner', matches: 1 },
        { playerId: 'bob', as: 'partner', matches: 1 },
        { playerId: 'bob', as: 'opponent', matches: 1 },
      ]),
    )
    expect(entry.playedWith).toHaveLength(5)
    expect(entry.playedWith[0].matches).toBe(2)
    expect(entry.tookPartWith.sort()).toEqual(['ann', 'bob', 'cat'])
  })
})

describe('buildPlayerRecord — Mexicano', () => {
  const t = event({ id: 'm1', format: 'mexicano', resultsSharedAt: null })

  it('counts a 12–12 tie as a draw and shares the place, at once (live standings)', () => {
    const matches = [match('m1', ['me', 'ann'], ['bob', 'cat'], 12, 12)]
    const [entry] = record({ tournaments: [t], registrations: four('m1'), matches }).events
    expect(entry.presetId).toBe('mexicano')
    expect(entry.result).toEqual({ kind: 'placed', place: 1, of: 4, won: 0, lost: 0, draws: 1 })
    expect(entry.games).toBeNull()
  })

  it('places below a winner', () => {
    const matches = [match('m1', ['me', 'ann'], ['bob', 'cat'], 10, 14)]
    const [entry] = record({ tournaments: [t], registrations: four('m1'), matches }).events
    expect(entry.result).toMatchObject({ kind: 'placed', place: 3, of: 4, lost: 1 })
  })
})

describe('buildPlayerRecord — King of the Court', () => {
  const t = event({ id: 'k1', format: 'king_of_court', resultsSharedAt: null })
  const regs = four('k1')
  const teams = (finalRank: number | null): TeamResultsByEvent =>
    new Map([
      [
        'k1',
        [
          { teamId: 'x', playerIds: ['bob', 'cat'], finalRank: 1, move: null },
          { teamId: 'y', playerIds: ['me', 'ann'], finalRank, move: null },
        ],
      ],
    ])

  it('places the team from the saved placing, with no matches recorded', () => {
    const [entry] = record({ tournaments: [t], registrations: regs, teamResults: teams(2) }).events
    expect(entry).toMatchObject({
      presetId: 'king_of_the_court',
      result: { kind: 'placed', place: 2, of: 2, won: 0, lost: 0, draws: 0 },
      games: null,
      playedWith: [{ playerId: 'ann', as: 'partner', matches: 0 }],
    })
  })

  it('shows played until the placing is saved', () => {
    const [entry] = record({
      tournaments: [t],
      registrations: regs,
      teamResults: teams(null),
    }).events
    expect(entry.result.kind).toBe('played')
  })
})

describe('finishedEventMatches', () => {
  it('keeps only the matches of finished events', () => {
    const done = event({ id: 'f1' })
    const live = event({ id: 'f2', date: '2026-12-06', time: '11:00' })
    const kept = finishedEventMatches({
      tournaments: [done, live],
      matches: [match('f1', ['me'], ['ann'], 1, 0), match('f2', ['me'], ['ann'], 1, 0)],
      now: NOW,
    })
    expect(kept.map((m) => m.tournamentId)).toEqual(['f1'])
  })
})

describe('buildPlayerRecord — edge cases', () => {
  it('has no events and zero totals for a member who has not played', () => {
    expect(record({ tournaments: [event({ id: 'e0' })] })).toEqual({
      events: [],
      totals: { events: 0, formats: 0, matches: { won: 0, lost: 0, draws: 0 }, games: null },
    })
  })

  it('counts a Mexicano player with no scored match as played 0–0', () => {
    const t = event({ id: 'm0', format: 'mexicano' })
    const [entry] = record({
      tournaments: [t],
      registrations: four('m0'),
      matches: [match('m0', ['me', 'ann'], ['bob', 'cat'], null, null)],
    }).events
    expect(entry.result).toMatchObject({ won: 0, lost: 0, draws: 0 })
    expect(entry.playedWith).toEqual([])
  })
})

describe('buildPlayerRecord — signup only', () => {
  it('records attendance as played', () => {
    const t = event({ id: 's1', format: 'signup_only', resultsSharedAt: null })
    const [entry] = record({ tournaments: [t], registrations: [reg('s1', 'me')] }).events
    expect(entry).toMatchObject({
      presetId: 'signup_only',
      result: { kind: 'played', won: 0, lost: 0, draws: 0 },
      games: null,
    })
  })
})

// ─── C-1: who took part ──────────────────────────────────────────────────────

describe('buildPlayerRecord — who took part', () => {
  const t = event({ id: 'a1' })

  it('counts a sub who played without a registration', () => {
    const regs = [
      reg('a1', 'ann'),
      reg('a1', 'bob'),
      reg('a1', 'cat'),
      reg('a1', 'dan', { noShowAt: 'x' }),
    ]
    const matches = [match('a1', ['me', 'ann'], ['bob', 'cat'], 15, 9)]
    const { events } = record({ tournaments: [t], registrations: regs, matches })
    expect(events.map((e) => e.eventId)).toEqual(['a1'])
    expect(events[0].result).toMatchObject({ won: 1 })
  })

  it('leaves out a no-show, and the event from their record', () => {
    const regs = [
      ...four('a1').filter((r) => r.playerId !== 'me'),
      reg('a1', 'me', { noShowAt: 'x' }),
    ]
    const matches = [match('a1', ['dan', 'ann'], ['bob', 'cat'], 15, 9)]
    expect(record({ tournaments: [t], registrations: regs, matches }).events).toEqual([])
    const { events } = record({ tournaments: [t], registrations: regs, matches, playerId: 'ann' })
    expect(events[0].tookPartWith).not.toContain('me')
  })

  it('leaves out the waitlist and a cancelled registration', () => {
    for (const status of ['waitlist', 'cancelled']) {
      expect(
        record({ tournaments: [t], registrations: [reg('a1', 'me', { status })] }).events,
      ).toEqual([])
    }
  })

  it('leaves out an event that has not finished', () => {
    const later = event({ id: 'u1', date: '2026-12-20' })
    expect(record({ tournaments: [later], registrations: [reg('u1', 'me')] }).events).toEqual([])
  })

  it('counts an event with applied ratings before its scheduled end', () => {
    const today = event({ id: 'r1', date: '2026-12-06', time: '23:00', status: 'completed' })
    expect(record({ tournaments: [today], registrations: [reg('r1', 'me')] }).events).toHaveLength(
      1,
    )
  })

  it('leaves a deleted partner out of who they played with, keeping the result', () => {
    const matches = [match('a1', ['me', 'gone'], ['bob', 'cat'], 15, 9)]
    const regs = [reg('a1', 'me'), reg('a1', 'gone'), reg('a1', 'bob'), reg('a1', 'cat')]
    const [entry] = record({ tournaments: [t], registrations: regs, matches }).events
    expect(entry.result).toMatchObject({ won: 1 })
    expect(entry.playedWith.map((p) => p.playerId)).not.toContain('gone')
    expect(entry.tookPartWith).not.toContain('gone')
  })
})

// ─── C-1: totals and the season ──────────────────────────────────────────────

describe('record totals', () => {
  const tournaments = [
    event({ id: 'a1', date: '2025-11-01' }),
    event({ id: 'm1', date: '2026-10-01', format: 'mexicano' }),
    event({ id: 'k1', date: '2026-11-01', format: 'king_of_court' }),
    event({ id: 's1', date: '2026-11-15', format: 'signup_only' }),
  ]
  const registrations = tournaments.flatMap((t) => four(t.id))
  const matches = [
    match('a1', ['me', 'ann'], ['bob', 'cat'], 15, 9),
    match('m1', ['me', 'ann'], ['bob', 'cat'], 12, 12),
    match('m1', ['me', 'bob'], ['ann', 'cat'], 9, 15),
  ]
  const full = record({ tournaments, registrations, matches })

  it('lists events newest first', () => {
    expect(full.events.map((e) => e.eventId)).toEqual(['s1', 'k1', 'm1', 'a1'])
  })

  it('adds events, formats and W–L across formats, games only where they count', () => {
    expect(full.totals).toEqual({
      events: 4,
      formats: 4,
      matches: { won: 1, lost: 1, draws: 1 },
      games: { for: 15, against: 9 },
    })
  })

  it('narrows to a calendar year', () => {
    const season = seasonSummary({ record: full, year: 2026 })
    expect(season.events.map((e) => e.eventId)).toEqual(['s1', 'k1', 'm1'])
    expect(season.totals).toEqual({
      events: 3,
      formats: 3,
      matches: { won: 0, lost: 1, draws: 1 },
      games: null,
    })
  })
})

// ─── C-2 ─────────────────────────────────────────────────────────────────────

describe('publicRecord', () => {
  // Five Americano nights of two matches each: one won, one lost.
  const nights = ['2026-09-10', '2026-10-01', '2026-10-15', '2026-11-01', '2026-11-20']
  const tournaments = nights.map((date, i) => event({ id: `a${i}`, date }))
  const registrations = tournaments.flatMap((t) => four(t.id))
  const matches = tournaments.flatMap((t) => [
    match(t.id, ['me', 'ann'], ['bob', 'cat'], 15, 9),
    match(t.id, ['me', 'bob'], ['ann', 'cat'], 9, 15),
  ])

  it('shows W–L and best finish over the last 3 months from 10 matches', () => {
    const full = record({ tournaments, registrations, matches })
    const shown = publicRecord({ record: full, now: new Date('2026-12-15T12:00:00') })
    expect(shown.events).toBe(4) // 10 Sep is outside the window
    expect(shown.matches).toBeNull() // 8 matches in the window
    expect(shown.bestFinish).toBeNull()

    const all = publicRecord({ record: full, now: new Date('2026-11-25T12:00:00') })
    expect(all.events).toBe(5)
    expect(all.matches).toEqual({ won: 5, lost: 5, total: 10 })
    expect(all.bestFinish).toEqual({ place: 2, of: 4 })
  })

  it('goes back 3 calendar months in local time, clamping the day', () => {
    const edge = [
      event({ id: 'feb', date: '2026-02-28' }),
      event({ id: 'feb27', date: '2026-02-27' }),
    ]
    const full = record({ tournaments: edge, registrations: edge.flatMap((e) => four(e.id)) })
    const shown = publicRecord({ record: full, now: new Date(2026, 4, 31, 0, 30) })
    expect(shown.events).toBe(1)
  })

  it('lists the latest 3 events all time, without W–L or who played', () => {
    const full = record({ tournaments, registrations, matches })
    const { recent } = publicRecord({ record: full, now: new Date('2027-06-01T12:00:00') })
    expect(recent.map((e) => e.eventId)).toEqual(['a4', 'a3', 'a2'])
    expect(Object.keys(recent[0]).sort()).toEqual(['date', 'eventId', 'name', 'place', 'presetId'])
  })
})

// ─── C-3 ─────────────────────────────────────────────────────────────────────

describe('sharedWith', () => {
  const past = [event({ id: 'a1', date: '2026-10-01' }), event({ id: 'a2', date: '2026-11-01' })]
  const next = event({ id: 'u1', date: '2026-12-20', resultsSharedAt: null })
  const registrations = [
    ...four('a1'),
    reg('a2', 'me'),
    reg('a2', 'dan'),
    reg('u1', 'me'),
    reg('u1', 'ann'),
    reg('u1', 'bob', { status: 'waitlist' }),
  ]
  const matches = [
    match('a1', ['me', 'ann'], ['bob', 'cat'], 15, 9),
    match('a1', ['me', 'bob'], ['ann', 'cat'], 9, 15),
  ]
  const mine = record({ tournaments: [...past, next], registrations, matches })
  const upcoming = registeredUpcoming({
    playerId: 'me',
    tournaments: [...past, next],
    registrations,
    now: NOW,
  })
  const league: LeagueEntry = {
    source: 'league',
    date: '2026-09-01',
    status: 'knockout',
    leagueId: 'l1',
    name: 'Spring league',
    partnerId: 'dan',
    division: 'mens',
    group: 'A',
    groupPlace: 1,
    furthest: 'group',
    won: 0,
    lost: 0,
  }

  it('lists upcoming events the player is registered for, soonest first', () => {
    expect(upcoming).toEqual([
      { eventId: 'u1', name: 'Event u1', date: '2026-12-20', playerIds: ['me', 'ann'] },
    ])
  })

  it('counts events both took part in, and matches as partners and opponents', () => {
    expect(sharedWith({ otherId: 'ann', record: mine, upcoming, leagues: [league] })).toEqual({
      events: 1,
      asPartner: 1,
      asOpponent: 1,
      last: { eventId: 'a1', name: 'Event a1', date: '2026-10-01' },
      nextTogether: { eventId: 'u1', name: 'Event u1', date: '2026-12-20' },
      leaguePartner: null,
    })
  })

  it('counts an event without a shared match, and a league partner', () => {
    expect(sharedWith({ otherId: 'dan', record: mine, upcoming, leagues: [league] })).toEqual({
      events: 1,
      asPartner: 0,
      asOpponent: 0,
      last: { eventId: 'a2', name: 'Event a2', date: '2026-11-01' },
      nextTogether: null,
      leaguePartner: { leagueId: 'l1', name: 'Spring league' },
    })
  })

  it('is null when nothing is shared; a waitlist place is not together', () => {
    const otherUpcoming = registeredUpcoming({
      playerId: 'me',
      tournaments: [next],
      registrations,
      now: NOW,
    })
    const empty = record({ tournaments: [], registrations: [] })
    expect(
      sharedWith({ otherId: 'bob', record: empty, upcoming: otherUpcoming, leagues: [] }),
    ).toBeNull()
  })
})

// ─── C-4 ─────────────────────────────────────────────────────────────────────

describe('partnerRecords', () => {
  const matches = [
    { team1Ids: ['me', 'ann'], team2Ids: ['bob', 'cat'], score1: 15, score2: 9 },
    { team1Ids: ['me', 'ann'], team2Ids: ['dan', 'gone'], score1: 12, score2: 12 },
    { team1Ids: ['me', 'bob'], team2Ids: ['ann', 'cat'], score1: 9, score2: 15 },
    { team1Ids: ['me', 'gone'], team2Ids: ['ann', 'dan'], score1: 3, score2: 21 },
  ].map((m) => ({ ...m, tournamentId: 'a1', completed: true }))
  const stats = buildPlayerStats('me', matches, [{ id: 'a1', date: '2026-11-01' }])
  const { partners, opponents } = partnerRecords({ stats, players: PLAYERS })

  it('sorts partners by matches, then won, with draws', () => {
    expect(partners).toEqual([
      { playerId: 'ann', matches: 2, won: 1, lost: 0, draws: 1 },
      { playerId: 'bob', matches: 1, won: 0, lost: 1, draws: 0 },
    ])
  })

  it('leaves out deleted members', () => {
    expect(opponents.map((o) => o.playerId)).toEqual(['cat', 'ann', 'dan', 'bob'])
    expect(opponents[1]).toEqual({ playerId: 'ann', matches: 2, won: 0, lost: 2, draws: 0 })
  })
})

describe('eventCounts', () => {
  it('counts finished events per member, matching each record, in one pass', () => {
    const tournaments = [
      event({ id: 'e1', date: '2026-10-01' }),
      event({ id: 'e2', date: '2026-11-01' }),
      event({ id: 'e3', date: '2099-01-01' }), // upcoming: not counted
    ]
    const registrations = [
      ...four('e1'),
      reg('e2', 'me'),
      reg('e2', 'ann'),
      reg('e2', 'dan', { status: 'waitlist' }),
      reg('e3', 'bob'),
    ]
    const matches = [match('e2', ['me'], ['ann'], 6, 3)]
    const counts = eventCounts({ tournaments, registrations, matches, players: PLAYERS, now: NOW })
    expect(counts.get('me')).toBe(2)
    expect(counts.get('bob')).toBe(1)
    expect(counts.get('dan')).toBeUndefined()
    for (const playerId of ['me', 'ann', 'bob', 'cat']) {
      const { totals } = buildPlayerRecord({
        playerId,
        tournaments,
        registrations,
        matches,
        teamResults: NO_TEAMS,
        players: PLAYERS,
        now: NOW,
      })
      expect(counts.get(playerId) ?? 0).toBe(totals.events)
    }
  })
})
