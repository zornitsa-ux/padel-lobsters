// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderWithClient } from '../../test/renderWithClient'
import OwnProfilePage from './OwnProfilePage'

// Invented players and events.
const h = vi.hoisted(() => ({
  tournaments: [] as unknown[],
  registrations: [] as unknown[],
  matches: [] as unknown[],
  players: [
    { id: 'me', name: 'Mia Test', status: 'active', playtomicLevel: 3, created_at: '2026-01-10' },
    { id: 'ann', name: 'Ann Example', status: 'active', playtomicLevel: 3 },
    { id: 'bob', name: 'Bob Sample', status: 'active', playtomicLevel: 3 },
    { id: 'cat', name: 'Cat Invented', status: 'active', playtomicLevel: 3 },
  ],
  firstRows: [] as { player_id: string; tournament_id: string }[],
}))

vi.mock('../../context/useApp', () => ({ useApp: () => ({ session: { user: { id: 'me' } } }) }))
vi.mock('../players/usePlayers', () => ({
  usePlayers: () => ({ data: h.players, isPending: false }),
}))
vi.mock('../events/useTournaments', () => ({
  useTournaments: () => ({ data: h.tournaments, isPending: false }),
}))
vi.mock('../events/useMatches', () => ({
  useAllMatches: () => ({ data: h.matches, isPending: false }),
}))
vi.mock('../events/useRegistrations', () => ({
  useAllRegistrations: () => ({ data: h.registrations, isPending: false }),
}))
vi.mock('../events/kingOfCourt/useTeamResultsByEvent', () => ({
  useTeamResultsByEvent: () => ({ byEvent: new Map(), isPending: false }),
}))
vi.mock('./firstEventPlayers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./firstEventPlayers')>()
  return {
    ...actual,
    useFirstEventPlayers: () => actual.firstEventPlayers({ rows: h.firstRows }),
  }
})
vi.mock('./leagueRecordQueries', () => ({
  fetchLeagueTeamsForPlayer: async () => ({ leagues: [], teams: [], matches: [] }),
}))

const event = (id: string, date: string, status = 'completed') => ({
  id,
  name: `Night ${id}`,
  date,
  time: '19:00',
  duration: 120,
  status,
  format: 'lobster_matching',
  resultsSharedAt: '2026-01-01T00:00:00Z',
})
const regs = (id: string) =>
  ['me', 'ann', 'bob', 'cat'].map((playerId) => ({
    tournamentId: id,
    playerId,
    status: 'registered',
    noShowAt: null,
  }))
const game = (id: string, s1: number, s2: number) => ({
  tournamentId: id,
  team1Ids: ['me', 'ann'],
  team2Ids: ['bob', 'cat'],
  score1: s1,
  score2: s2,
  completed: true,
})

const show = () =>
  renderWithClient(
    <MemoryRouter>
      <OwnProfilePage />
    </MemoryRouter>,
  )

describe('OwnProfilePage', () => {
  beforeEach(() => {
    h.tournaments = []
    h.registrations = []
    h.matches = []
    h.firstRows = []
  })
  afterEach(cleanup)

  it('welcomes a member before their first event, with its date and no tiles', () => {
    h.tournaments = [event('up', '2099-12-11', 'upcoming')]
    h.registrations = regs('up')
    h.firstRows = [{ player_id: 'me', tournament_id: 'up' }]
    show()
    expect(
      screen.getByText(/Welcome to the Lobsters! Fri 11 Dec is your first event\./),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: /Night up/ }).getAttribute('href')).toBe(
      '/events/up/info',
    )
    expect(screen.queryByText('Your matches')).toBeNull()
  })

  it('shows no welcome to a member booked in who is not new (a seed rating)', () => {
    h.tournaments = [event('up', '2099-12-11', 'upcoming')]
    h.registrations = regs('up')
    show()
    expect(screen.queryByText(/Welcome to the Lobsters!/)).toBeNull()
    expect(screen.getByRole('link', { name: /Night up/ })).toBeTruthy()
  })

  it('asks a member with nothing booked to join an event', () => {
    show()
    expect(
      screen.getByText('Welcome to the Lobsters! Join an event to start your record.'),
    ).toBeTruthy()
  })

  it('shows the first event with who they played with, and no season tiles', () => {
    h.tournaments = [event('e1', '2026-11-01')]
    h.registrations = regs('e1')
    h.matches = [game('e1', 15, 9)]
    show()
    expect(screen.getByText('Your first Lobsters event')).toBeTruthy()
    const list = screen.getByRole('list', { name: 'You played with' })
    expect(within(list).getByText('Ann Example')).toBeTruthy()
    expect(within(list).getByText('Partner · 1 match')).toBeTruthy()
    expect(screen.queryByText(/This season/)).toBeNull()
  })

  it('shows a regular their last event, events, partners, opponents and matches', () => {
    h.tournaments = [event('e1', '2026-10-01'), event('e2', '2026-11-01')]
    h.registrations = [...regs('e1'), ...regs('e2')]
    h.matches = [game('e1', 15, 9), game('e2', 10, 14)]
    show()
    expect(screen.getByText('Last event')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Your events' }).querySelectorAll('li')).toHaveLength(2)
    const partners = screen.getByRole('list', { name: 'Partners' })
    expect(within(partners).getByText('2 matches · 1W 1L')).toBeTruthy()
    expect(within(partners).getByRole('link').getAttribute('href')).toBe('/community/ann')
    expect(screen.getByRole('list', { name: 'Opponents' })).toBeTruthy()
    expect(screen.getByText('50%')).toBeTruthy()
  })
})
