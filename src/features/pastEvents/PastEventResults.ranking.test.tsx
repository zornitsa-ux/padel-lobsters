// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { mkMatch, mkRegistration } from '../../test/factories'

vi.mock('../../context/useApp', () => ({
  useApp: () => ({ isAdmin: false, session: { user: { id: 'p2' } } }),
}))
vi.mock('../players/usePlayers', () => ({ usePlayers: () => ({ data: players }) }))
vi.mock('../events/useMatches', () => ({ useAllMatches: () => ({ data: matches }) }))
vi.mock('../events/useRegistrations', () => ({
  useAllRegistrations: () => ({ data: registrations }),
}))
vi.mock('../oscars/useOscarResultsFor', () => ({
  useOscarResultsFor: () => ({ byTournamentId: {} }),
}))
vi.mock('../events/kingOfCourt/useTeamResultsByEvent', () => ({
  useTeamResultsByEvent: () => ({ byEvent: new Map(), isPending: false }),
}))

const { default: PastEventResults } = await import('./PastEventResults')

const players = [
  { id: 'p1', name: 'Ada Lovelace' },
  { id: 'p2', name: 'Grace Hopper' },
  { id: 'p3', name: 'Katherine Johnson' },
  { id: 'p4', name: 'Margaret Hamilton' },
  { id: 'sub', name: 'Dorothy Vaughan' },
]

const tournaments = [
  {
    id: 't1',
    name: 'Saturday Lobster',
    status: 'completed',
    format: 'lobster_matching',
    date: '2026-01-10',
    time: '19:00',
    duration: 90,
    resultsSharedAt: '2026-01-11T09:00:00Z',
  },
]

// p1 didn't show; the sub played their match and scored the most.
const registrations = [
  mkRegistration({
    id: 'r1',
    playerId: 'p1',
    tournamentId: 't1',
    noShowAt: '2026-01-10T19:30:00Z',
  }),
  ...['p2', 'p3', 'p4'].map((playerId) =>
    mkRegistration({ id: `r-${playerId}`, playerId, tournamentId: 't1' }),
  ),
]
const matches = [
  mkMatch({
    id: 'm1',
    tournamentId: 't1',
    team1Ids: ['sub', 'p2'],
    team2Ids: ['p3', 'p4'],
    score1: 10,
    score2: 6,
    completed: true,
  }),
]

afterEach(cleanup)

describe('PastEventResults: the final ranking (EV-D13)', () => {
  it('ranks the sub and leaves the no-show out (#240)', () => {
    render(<PastEventResults tournaments={tournaments as never} onNavigate={vi.fn()} />)
    fireEvent.click(screen.getByText('Saturday Lobster'))

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(4)
    expect(rows.some((r) => /Dorothy/.test(r.textContent ?? ''))).toBe(true)
    expect(rows.some((r) => /Ada/.test(r.textContent ?? ''))).toBe(false)
  })
})
