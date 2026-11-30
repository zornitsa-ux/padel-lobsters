// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { mkRegistration } from '../../test/factories'

const m = vi.hoisted(() => ({
  session: { user: { id: 'p1' } } as unknown,
  teamResults: new Map() as Map<string, unknown[]>,
  pending: false,
}))

vi.mock('../../context/useApp', () => ({
  useApp: () => ({ isAdmin: false, session: m.session }),
}))
vi.mock('../players/usePlayers', () => ({ usePlayers: () => ({ data: players }) }))
vi.mock('../events/useMatches', () => ({ useAllMatches: () => ({ data: [] }) }))
vi.mock('../events/useRegistrations', () => ({
  useAllRegistrations: () => ({ data: registrations }),
}))
vi.mock('../oscars/useOscarResultsFor', () => ({
  useOscarResultsFor: () => ({ byTournamentId: {} }),
}))
vi.mock('../events/kingOfCourt/useTeamResultsByEvent', () => ({
  useTeamResultsByEvent: () => ({ byEvent: m.teamResults, isPending: m.pending }),
}))

const { default: PastEventResults } = await import('./PastEventResults')

const players = [
  { id: 'p1', name: 'Ada Lovelace' },
  { id: 'p2', name: 'Grace Hopper' },
  { id: 'p3', name: 'Katherine Johnson' },
  { id: 'p4', name: 'Margaret Hamilton' },
]

// Never finished: King of the Court is over by the clock (D-026).
const tournaments = [
  {
    id: 'k1',
    name: 'King Sunday',
    status: 'upcoming',
    format: 'king_of_court',
    date: '2026-01-11',
    time: '10:00',
    duration: 120,
    resultsSharedAt: null,
    courts: [
      { name: 'Centre', booked: true },
      { name: 'Back', booked: true },
    ],
  },
]

const registrations = ['p1', 'p2', 'p3', 'p4'].map((playerId) =>
  mkRegistration({ id: `r-${playerId}`, playerId, tournamentId: 'k1', status: 'registered' }),
)

const open = () => {
  render(<PastEventResults tournaments={tournaments as never} onNavigate={vi.fn()} />)
  fireEvent.click(screen.getByText('King Sunday'))
}

beforeEach(() => {
  m.session = { user: { id: 'p1' } }
  m.pending = false
  m.teamResults = new Map([
    [
      'k1',
      [
        { teamId: 'b', playerIds: ['p3', 'p4'], finalRank: 1, move: null },
        { teamId: 'a', playerIds: ['p1', 'p2'], finalRank: null, move: null },
      ],
    ],
  ])
})

afterEach(cleanup)

describe('PastEventResults on King of the Court', () => {
  it('lists the event once over and ranks its teams, with no reveal gate', () => {
    open()

    expect(screen.getByText(/2 teams/)).toBeTruthy()
    expect(screen.getByText('Katherine & Margaret')).toBeTruthy()
    expect(screen.getByText('Not ranked')).toBeTruthy()
    expect(screen.queryByText(/results pending/i)).toBeNull()
    expect(screen.queryByText(/pts/)).toBeNull()
    expect(screen.getByRole('button', { name: 'View event results →' })).toBeTruthy()
  })

  it("links to the event's info page as well as its results", () => {
    const onNavigate = vi.fn()
    render(<PastEventResults tournaments={tournaments as never} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByText('King Sunday'))

    fireEvent.click(screen.getByRole('button', { name: 'Event info' }))
    expect(onNavigate).toHaveBeenCalledWith('registration', expect.objectContaining({ id: 'k1' }))
  })

  it('shows courts moved and the Biggest climber (D-028)', () => {
    const move = { startCourtIndex: 1, finalCourtIndex: 0, gained: 1 }
    m.teamResults = new Map([
      ['k1', [{ teamId: 'b', playerIds: ['p3', 'p4'], finalRank: 1, move }]],
    ])
    open()

    expect(screen.getByText(/Biggest climber/).textContent).toBe(
      '🚀 Biggest climber: Katherine & Margaret (Back → King court ↑1)',
    )
  })

  it('claims nothing while the teams load', () => {
    m.pending = true
    open()

    expect(screen.queryByText(/no final standings/i)).toBeNull()
    expect(screen.queryByText('Katherine & Margaret')).toBeNull()
  })

  it('asks signed-out viewers to sign in for the standings', () => {
    m.session = null
    open()

    expect(screen.getByText('Sign in to see the final standings.')).toBeTruthy()
  })
})

describe('PastEventResults links back to the event (event-system EV5)', () => {
  it("offers an Americano's info page next to its results", () => {
    const americano = {
      id: 'a1',
      name: 'Lobster Sunday',
      status: 'completed',
      format: 'lobster_matching',
      date: '2026-01-04',
      time: '10:00',
      duration: 120,
      resultsSharedAt: '2026-01-04T13:00:00Z',
      courts: [],
    }
    const onNavigate = vi.fn()
    render(<PastEventResults tournaments={[americano] as never} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByText('Lobster Sunday'))

    expect(screen.getByRole('button', { name: 'View full match scores →' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Event info' }))
    expect(onNavigate).toHaveBeenCalledWith('registration', expect.objectContaining({ id: 'a1' }))
  })

  it('opens a signup-only event to its info alone, with no results (EV-D9)', () => {
    const signupOnly = {
      id: 's1',
      name: 'Friday session',
      status: 'upcoming',
      format: 'signup_only',
      date: '2026-01-09',
      time: '19:00',
      duration: 90,
      resultsSharedAt: null,
      courts: [],
    }
    const onNavigate = vi.fn()
    render(<PastEventResults tournaments={[signupOnly] as never} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByText('Friday session'))

    expect(screen.getByRole('button', { name: 'Event info' })).toBeTruthy()
    expect(screen.queryByText(/standings|results|podium/i)).toBeNull()
  })

  it('links a signup-only event to its Results once raffle winners are published', () => {
    const signupOnly = {
      id: 's2',
      name: 'Friday raffle',
      status: 'upcoming',
      format: 'signup_only',
      date: '2026-01-16',
      time: '19:00',
      duration: 90,
      resultsSharedAt: null,
      rafflePublishedAt: '2026-01-16T21:00:00Z',
      courts: [],
    }
    const onNavigate = vi.fn()
    render(<PastEventResults tournaments={[signupOnly] as never} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByText('Friday raffle'))

    fireEvent.click(screen.getByRole('button', { name: 'View event results →' }))
    expect(onNavigate).toHaveBeenCalledWith('scores', expect.objectContaining({ id: 's2' }))
  })
})
