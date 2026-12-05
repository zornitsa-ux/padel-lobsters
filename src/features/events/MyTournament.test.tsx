// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import type { NormalisedTournament } from '../../lib/normalise'
import type { EventPhase } from './eventPhase'
import { mkMatch, mkRegistration } from '../../test/factories'
import { atLock } from '../../test/clock'

const mockRegisterPlayer = vi.fn()
const mockUpdateRegistration = vi.fn()

let mockSession: unknown = { user: { id: 'p1', app_metadata: { role: 'player' } } }
let mockPhase: EventPhase = 'live'
let registrations: unknown[] = []
let matches: unknown[] = []

const players = [
  { id: 'p1', name: 'Ada Lovelace' },
  { id: 'p2', name: 'Grace Hopper' },
  { id: 'p3', name: 'Katherine Johnson' },
  { id: 'p4', name: 'Margaret Hamilton' },
]

vi.mock('../levelling/useMyLevelling', () => import('../../test/levellingMock'))
vi.mock('../../context/useApp', () => ({
  useApp: () => fixtureAuth(mockSession),
}))
vi.mock('../players/usePlayers', () => ({
  usePlayers: () => ({ data: players }),
}))
vi.mock('./useMatches', () => ({
  useMatches: () => ({ data: matches }),
}))
vi.mock('./useRegistrations', () => ({
  useRegistrations: () => ({ data: registrations }),
  useRegistrationActions: () => ({
    registerPlayer: mockRegisterPlayer,
    updateRegistration: mockUpdateRegistration,
  }),
}))
vi.mock('./useEventPhase', () => ({
  useEventPhase: () => ({ phase: mockPhase, oscarsPhase: 'not_created' }),
}))

vi.mock('./teams/useTeams', () => ({
  useTeamEntries: () => ({ entries: [] }),
}))

const mockSync = vi.fn()
vi.mock('./useTournamentSync', () => ({
  useTournamentSync: (args: unknown) => mockSync(args),
}))

import MyTournament from './MyTournament'
import { fixtureAuth } from '../../test/sessions'

const baseTournament: Partial<NormalisedTournament> = {
  id: 't1',
  name: 'Summer Smash',
  maxPlayers: 16,
  status: 'upcoming',
  resultsSharedAt: null,
  totalPrice: 0,
  tikkieLink: '',
  courts: [],
}

const renderMyTournament = (overrides: Partial<NormalisedTournament> = {}) =>
  render(
    <MyTournament
      tournament={{ ...baseTournament, ...overrides } as NormalisedTournament}
      onNavigate={vi.fn()}
    />,
  )

beforeEach(() => {
  vi.clearAllMocks()
  mockSession = { user: { id: 'p1', app_metadata: { role: 'player' } } }
  mockPhase = 'live'
  registrations = []
  matches = []
})

afterEach(cleanup)

describe('MyTournament — next match, partner, opponents', () => {
  it('shows the correct next match, partner and opponents for the signed-in player', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '3',
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: false,
      }),
    ]

    renderMyTournament()

    expect(screen.getByText('Round 1')).not.toBeNull()
    expect(screen.getByText(/Court 3/)).not.toBeNull()
    expect(screen.getByText('Grace')).not.toBeNull() // partner
    expect(screen.getByText('Katherine')).not.toBeNull() // opponent
    expect(screen.getByText('Margaret')).not.toBeNull() // opponent
  })

  it('picks the earliest unscored match as next, not a later one', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '1',
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 6,
        score2: 3,
      }),
      mkMatch({
        id: 'm2',
        round: 2,
        court: '5',
        team1Ids: ['p1', 'p3'],
        team2Ids: ['p2', 'p4'],
        completed: false,
      }),
    ]

    renderMyTournament()

    expect(screen.getByText('Round 2')).not.toBeNull()
    expect(screen.getByText(/Court 5/)).not.toBeNull()
  })
})

describe('MyTournament — sitting out', () => {
  it('shows a sitting-out message when registered but not in the current round', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    // Round 1 exists (unscored) but p1 has no match in it anywhere.
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '1',
        team1Ids: ['p2', 'p3'],
        team2Ids: ['p4', 'p1_partner_not_me'],
        completed: false,
      }),
    ]

    renderMyTournament()

    expect(screen.getByText(/Sitting out/i)).not.toBeNull()
  })
})

describe('MyTournament — not registered', () => {
  it('offers registration when the player has no row', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'someone-else', status: 'registered' })]
    matches = []
    mockPhase = 'open'

    renderMyTournament({ date: '2099-06-01' })

    expect(screen.getByText(/haven't signed up yet/i)).not.toBeNull()
    expect(screen.getByRole('button', { name: /register for this event/i })).not.toBeNull()
  })
})

describe('MyTournament — no schedule yet', () => {
  it('shows only registration status, no match content, when there is no schedule', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = []
    mockPhase = 'open'

    renderMyTournament()

    expect(screen.getByText(/you're registered/i)).not.toBeNull()
    expect(screen.queryByText(/Round/)).toBeNull()
    expect(screen.queryByText(/Sitting out/i)).toBeNull()
  })
})

describe('MyTournament — share with friends', () => {
  const open = { date: '2099-06-01' }

  it('asks a registered player to share while sign-ups are open', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    mockPhase = 'open'

    renderMyTournament(open)

    expect(screen.getByRole('button', { name: 'Share with friends' })).not.toBeNull()
  })

  it('does not ask a player who has not registered, or once the event has started', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'someone-else', status: 'registered' })]
    mockPhase = 'open'
    renderMyTournament(open)
    expect(screen.queryByRole('button', { name: 'Share with friends' })).toBeNull()
    cleanup()

    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    mockPhase = 'live'
    renderMyTournament({ ...open, status: 'active' })
    expect(screen.queryByRole('button', { name: 'Share with friends' })).toBeNull()
  })
})

describe('MyTournament — nothing to join once finished (EV-D1)', () => {
  it('offers Register before the end and nothing after it', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'someone-else', status: 'registered' })]
    mockPhase = 'open'
    renderMyTournament({ date: '2099-06-01' })
    expect(screen.queryByRole('button', { name: 'Register for this event' })).not.toBeNull()
    cleanup()

    mockPhase = 'social'
    renderMyTournament({ date: '2020-06-01' })
    expect(screen.queryByRole('button', { name: /register|waitlist/i })).toBeNull()
  })
})

describe('MyTournament — closed from the lock (EV-D12)', () => {
  afterEach(() => vi.useRealTimers())

  it('offers no signup or waitlist, and says registration closed', () => {
    const event = { date: '2099-06-01', time: '19:00' }
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(atLock({ tournament: event }))
    mockPhase = 'open'
    for (const status of ['not_registered', 'waitlist'] as const) {
      registrations =
        status === 'waitlist'
          ? [mkRegistration({ id: 'r1', playerId: 'p1', status: 'waitlist' })]
          : [mkRegistration({ id: 'r1', playerId: 'someone-else', status: 'registered' })]
      renderMyTournament(event)
      expect(screen.getByText(/registration closed 12 hours before the start/i)).not.toBeNull()
      expect(screen.queryByRole('button', { name: /register|waitlist/i })).toBeNull()
      cleanup()
    }
  })
})

describe('MyTournament — still renders after completion', () => {
  it('keeps showing the players own match results once the tournament is completed', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '2',
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 6,
        score2: 4,
      }),
    ]
    mockPhase = 'social'

    renderMyTournament({ status: 'completed', resultsSharedAt: null })

    expect(screen.getByText(/your rounds/i)).not.toBeNull()
    expect(screen.getByText('6–4')).not.toBeNull()
  })

  it('does not hide the surface for a registered admin either', () => {
    mockSession = { user: { id: 'p1', app_metadata: { role: 'admin' } } }
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '2',
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 6,
        score2: 4,
      }),
    ]
    mockPhase = 'social'

    renderMyTournament({ status: 'completed', resultsSharedAt: null })

    expect(screen.getByText(/your rounds/i)).not.toBeNull()
  })
})

describe('MyTournament — signup only (EV-D9, EV10)', () => {
  it("hides a converted event's old matches: it records no play", () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        court: '2',
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 0,
        score2: 0,
      }),
    ]
    mockPhase = 'social'

    renderMyTournament({ status: 'completed', resultsSharedAt: null, format: 'signup_only' })

    expect(screen.queryByText(/your rounds/i)).toBeNull()
    expect(screen.queryByText('0–0')).toBeNull()
  })
})

describe('MyTournament — live score sync', () => {
  it('subscribes to the tournament channel while scores can still move', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]

    renderMyTournament({ status: 'upcoming' })

    expect(mockSync).toHaveBeenCalledWith({ tournamentId: 't1', enabled: true })
  })

  it('does not subscribe once the event is completed and scores are frozen', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    mockPhase = 'social'

    renderMyTournament({ status: 'completed' })

    expect(mockSync).toHaveBeenCalledWith({ tournamentId: 't1', enabled: false })
  })

  it('does not subscribe for a signed-out viewer', () => {
    mockSession = null

    renderMyTournament({ status: 'upcoming' })

    expect(mockSync).toHaveBeenCalledWith({ tournamentId: 't1', enabled: false })
  })
})

describe('MyTournament — every round is visible', () => {
  const fourRounds = () => [
    mkMatch({
      id: 'm1',
      round: 1,
      court: '1',
      team1Ids: ['p1', 'p2'],
      team2Ids: ['p3', 'p4'],
      completed: true,
      score1: 6,
      score2: 3,
    }),
    mkMatch({
      id: 'm2',
      round: 2,
      court: '2',
      team1Ids: ['p1', 'p3'],
      team2Ids: ['p2', 'p4'],
      completed: false,
    }),
    mkMatch({
      id: 'm3',
      round: 3,
      court: '3',
      team1Ids: ['p1', 'p4'],
      team2Ids: ['p2', 'p3'],
      completed: false,
    }),
    // p1 sits round 4 out.
    mkMatch({ id: 'm4', round: 4, court: '4', team1Ids: ['p2', 'p3'], team2Ids: ['p4', 'p5'] }),
  ]

  it('lists every round, not just the next one', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = fourRounds()

    renderMyTournament()

    expect(screen.getByText(/Round 1/)).not.toBeNull()
    expect(screen.getByText('Round 2')).not.toBeNull() // hero chip
    expect(screen.getByText(/Round 3/)).not.toBeNull()
    expect(screen.getByText(/Round 4 · Sitting out/)).not.toBeNull()
  })

  it('marks only the soonest unscored round as up next', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = fourRounds()

    renderMyTournament()

    expect(screen.getAllByText(/up next/i)).toHaveLength(1)
    expect(screen.getByText(/Court 2/)).not.toBeNull() // the up-next court
  })

  it('shows the next round under Up next, not again in Your rounds', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = fourRounds()

    renderMyTournament()

    const upNext = screen.getByRole('region', { name: 'Up next' })
    const yourRounds = screen.getByRole('region', { name: 'Your rounds' })
    expect(within(upNext).getByText('Round 2')).not.toBeNull()
    expect(within(yourRounds).queryByText(/Round 2/)).toBeNull()
  })

  it('puts sitting out the round being played under Up next, before the next match', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    // Round 1 is scored; p1 sits out round 2, which is being played, and plays round 3.
    matches = [
      fourRounds()[0],
      mkMatch({ id: 'm2', round: 2, court: '2', team1Ids: ['p2', 'p3'], team2Ids: ['p4', 'p5'] }),
      fourRounds()[2],
    ]

    renderMyTournament()

    const upNext = screen.getByRole('region', { name: 'Up next' })
    const sitOut = within(upNext).getByText('Round 2 · Sitting out')
    const nextMatch = within(upNext).getByText('Round 3')
    expect(sitOut.compareDocumentPosition(nextMatch)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(within(upNext).getByText("You're back for Round 3")).not.toBeNull()
    const yourRounds = screen.getByRole('region', { name: 'Your rounds' })
    expect(within(yourRounds).queryByText(/Round 2/)).toBeNull()
  })

  it('shows the score and outcome on rounds that are already saved', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = fourRounds()

    renderMyTournament()

    expect(screen.getByText('6–3')).not.toBeNull()
    expect(screen.getByText('Won')).not.toBeNull()
    // Rounds still to play carry no score.
    expect(screen.getByText('Later')).not.toBeNull()
  })

  it('shows every round in the set phase, before any score exists', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = fourRounds().map((m) => ({ ...m, completed: false, score1: null, score2: null }))
    mockPhase = 'set'

    renderMyTournament()

    expect(screen.getByText('Round 1')).not.toBeNull() // hero chip
    expect(screen.getByText(/Round 2/)).not.toBeNull()
    expect(screen.getByText(/Round 3/)).not.toBeNull()
    expect(screen.getByText(/Round 4 · Sitting out/)).not.toBeNull()
  })
})

describe('MyTournament — results embargo (D-029)', () => {
  it('never shows a placing while resultsWithheld is true, even if the phase claims revealed', () => {
    registrations = [mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' })]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 6,
        score2: 4,
      }),
    ]
    // Phase mock claims 'revealed', but the tournament itself is not
    // completed/shared — resultsWithheld() must be computed off the real
    // tournament, not trusted from the phase alone.
    mockPhase = 'revealed'

    renderMyTournament({ status: 'completed', resultsSharedAt: null })

    expect(screen.queryByText(/final placing/i)).toBeNull()
    expect(screen.queryByText(/^#\d/)).toBeNull()
  })

  it('shows the placing once genuinely revealed', () => {
    registrations = [
      mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' }),
      mkRegistration({ id: 'r2', playerId: 'p2', status: 'registered' }),
      mkRegistration({ id: 'r3', playerId: 'p3', status: 'registered' }),
      mkRegistration({ id: 'r4', playerId: 'p4', status: 'registered' }),
    ]
    matches = [
      mkMatch({
        id: 'm1',
        round: 1,
        team1Ids: ['p1', 'p2'],
        team2Ids: ['p3', 'p4'],
        completed: true,
        score1: 6,
        score2: 4,
      }),
    ]
    mockPhase = 'revealed'

    renderMyTournament({ status: 'completed', resultsSharedAt: '2026-07-29T10:00:00.000Z' })

    expect(screen.getByText(/your final placing/i)).not.toBeNull()
  })
})

describe('MyTournament — a Mexicano placing (G8)', () => {
  const fourRegistered = () =>
    ['p1', 'p2', 'p3', 'p4'].map((playerId) =>
      mkRegistration({ id: `r-${playerId}`, playerId, status: 'registered' }),
    )
  const roundOne = () => [
    mkMatch({
      id: 'm1',
      round: 1,
      team1Ids: ['p1', 'p2'],
      team2Ids: ['p3', 'p4'],
      completed: true,
      score1: 16,
      score2: 8,
    }),
  ]

  it('shows the placing so far during the night', () => {
    registrations = fourRegistered()
    matches = roundOne()
    mockPhase = 'live'

    renderMyTournament({ format: 'mexicano', date: '2099-01-01', time: '19:00' })

    expect(screen.getByText('Your placing so far')).not.toBeNull()
    expect(screen.queryByText(/final placing/i)).toBeNull()
  })

  it('calls it final once the event is finished', () => {
    registrations = fourRegistered()
    matches = roundOne()
    mockPhase = 'revealed'

    renderMyTournament({ format: 'mexicano', date: '2026-01-10', time: '19:00' })

    expect(screen.getByText('Your final placing this event')).not.toBeNull()
  })

  it('shows no placing during an Americano', () => {
    registrations = fourRegistered()
    matches = roundOne()
    mockPhase = 'live'

    renderMyTournament({ format: 'lobster_matching', date: '2099-01-01', time: '19:00' })

    expect(screen.queryByText(/placing/i)).toBeNull()
  })
})
