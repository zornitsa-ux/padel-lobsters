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

const ids = ['ada', 'grace', 'kath', 'meg', 'dot', 'hedy']
const players = [
  { id: 'ada', name: 'Ada Lovelace' },
  { id: 'grace', name: 'Grace Hopper' },
  { id: 'kath', name: 'Katherine Johnson' },
  { id: 'meg', name: 'Margaret Hamilton' },
  { id: 'dot', name: 'Dorothy Vaughan' },
  { id: 'hedy', name: 'Hedy Lamarr' },
]

const tournaments = [
  {
    id: 't1',
    name: 'Mexicano Night',
    status: 'upcoming',
    format: 'mexicano',
    genderMode: 'mixed',
    date: '2026-01-10',
    time: '19:00',
    duration: 90,
    resultsSharedAt: null,
  },
]

const registrations = ids.map((playerId) =>
  mkRegistration({ id: `r-${playerId}`, playerId, tournamentId: 't1' }),
)

const match = (id: string, round: number, team1Ids: string[], team2Ids: string[], s1: number) =>
  mkMatch({
    id,
    round,
    tournamentId: 't1',
    team1Ids,
    team2Ids,
    score1: s1,
    score2: 24 - s1,
    completed: true,
  })

// Ada plays twice for 24 (12 a match). Grace and Hedy sit out round 1 and
// win round 2 16–8, as Kath won round 1: 16 a match, fewer in total. The
// three never met, so they share first.
const matches = [
  match('m1', 1, ['ada', 'kath'], ['meg', 'dot'], 16),
  match('m2', 2, ['ada', 'meg'], ['grace', 'hedy'], 8),
]

afterEach(cleanup)

const openCard = () => {
  render(<PastEventResults tournaments={tournaments as never} onNavigate={vi.fn()} />)
  fireEvent.click(screen.getByText('Mexicano Night'))
}

describe('PastEventResults: a Mexicano (G1, G5, G9)', () => {
  it('shows the average and ranks by it, so fewer total points can sit higher', () => {
    openCard()
    const table = screen.getByRole('table')
    expect(within(table).getByText('Avg')).toBeTruthy()
    expect(within(table).queryByText('Pts')).toBeNull()

    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0].textContent).toMatch(/16\.0$/)
    expect(rows[3].textContent).toMatch(/Ada.*24-24.*12\.0/)
  })

  it('numbers a shared place once for each tied player', () => {
    openCard()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    const place = (name: RegExp) =>
      rows.find((r) => name.test(r.textContent ?? ''))?.querySelector('td')?.textContent
    expect(place(/Grace/)).toBe('1')
    expect(place(/Hedy/)).toBe('1')
    expect(place(/Katherine/)).toBe('1')
    expect(place(/Ada/)).toBe('4')
  })

  it('puts the average on the podium', () => {
    openCard()
    expect(screen.getAllByText('16pts')).toHaveLength(3)
    expect(screen.getAllByText('🥇')).toHaveLength(3)
  })

  it('shows no Mixed pill', () => {
    openCard()
    expect(screen.queryByText('Mixed')).toBeNull()
  })
})
