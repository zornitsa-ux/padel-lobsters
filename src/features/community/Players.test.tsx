// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderWithClient } from '../../test/renderWithClient'

type TestPlayer = {
  id: string
  name: string
  status: string
  created_at: string
  preferredPosition?: string
  playtomicLevel?: number | null
}

const h = vi.hoisted(() => ({
  session: null as null | { user: { id: string } },
  players: [
    {
      id: 'p1',
      name: 'Ada Lovelace',
      status: 'active',
      created_at: '2026-01-01',
      preferredPosition: 'left',
      playtomicLevel: 2.5,
    },
    { id: 'p9', name: 'Anonymous Crab #9', status: 'deleted', created_at: '2026-01-02' },
    {
      id: 'p2',
      name: 'Grace Hopper',
      status: 'active',
      created_at: '2026-01-03',
      preferredPosition: 'right',
      playtomicLevel: 4.1,
    },
    { id: 'g1', name: 'Guest Gil', status: 'guest', created_at: '2026-01-04' },
  ] as TestPlayer[],
  tournaments: [] as unknown[],
  registrations: [] as unknown[],
  firstRows: [] as { player_id: string; tournament_id: string }[],
}))

vi.mock('../../context/useApp', () => ({ useApp: () => ({ session: h.session }) }))
vi.mock('../players/usePlayers', () => ({
  usePlayers: () => ({ data: h.players, isPending: false, isError: false, isSuccess: true }),
}))
vi.mock('../profile/useProfileRecord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../profile/useProfileRecord')>()),
  useRecordInputs: () => ({
    tournaments: h.tournaments,
    registrations: h.registrations,
    matches: [],
    players: h.players,
    teamResults: new Map(),
    isPending: false,
  }),
}))

vi.mock('../profile/firstEventPlayers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../profile/firstEventPlayers')>()
  return {
    ...actual,
    useFirstEventPlayers: () => actual.firstEventPlayers({ rows: h.firstRows }),
  }
})

import Players from './Players'

const render = () =>
  renderWithClient(
    <MemoryRouter>
      <Players />
    </MemoryRouter>,
  )

const event = (id: string, date: string) => ({
  id,
  name: `Night ${id}`,
  date,
  status: 'upcoming',
  resultsSharedAt: null,
  format: 'americano',
})
const reg = (playerId: string, tournamentId: string) => ({
  playerId,
  tournamentId,
  status: 'registered',
  noShowAt: null,
})

afterEach(() => {
  cleanup()
  h.session = null
  h.tournaments = []
  h.registrations = []
  h.firstRows = []
  h.players = h.players.slice(0, 4)
})

describe('Community', () => {
  it('leaves deleted members and guests out of the list and the count', () => {
    render()
    expect(screen.getByText('Everyone (2)')).toBeTruthy()
    expect(screen.getByText(/Ada/)).toBeTruthy()
    expect(screen.queryByText(/Anonymous/)).toBeNull()
    expect(screen.queryByText(/Gil/)).toBeNull()
  })

  it('shows side and events count on each row', () => {
    render()
    expect(screen.getByText('Left side · 0 events')).toBeTruthy()
    expect(screen.getByText('Right side · 0 events')).toBeTruthy()
  })

  it('filters by side', () => {
    render()
    fireEvent.click(screen.getByRole('button', { name: 'Right side' }))
    expect(screen.queryByText(/Ada/)).toBeNull()
    expect(screen.getByText(/Grace/)).toBeTruthy()
  })

  it('filters to players near your level', () => {
    h.session = { user: { id: 'p1' } }
    h.players = [
      ...h.players,
      {
        id: 'p3',
        name: 'Mary Somerville',
        status: 'active',
        created_at: '2026-01-05',
        playtomicLevel: 2.95,
      },
      {
        id: 'p4',
        name: 'Emmy Noether',
        status: 'active',
        created_at: '2026-01-06',
        playtomicLevel: null,
      },
    ]
    render()
    fireEvent.click(screen.getByRole('button', { name: 'Near your level' }))
    expect(screen.getByText(/Mary/)).toBeTruthy()
    expect(screen.queryByText(/Grace/)).toBeNull()
    expect(screen.queryByText(/Emmy/)).toBeNull()
  })

  it('offers no level filter when you have no level', () => {
    render()
    expect(screen.queryByRole('button', { name: 'Near your level' })).toBeNull()
  })

  it('marks a member at their first event as a New Lobster', () => {
    h.session = { user: { id: 'p1' } }
    h.tournaments = [event('e1', '2099-01-10')]
    h.registrations = [reg('p1', 'e1'), reg('p2', 'e1')]
    h.firstRows = [{ player_id: 'p2', tournament_id: 'e1' }]
    render()
    const section = screen.getByText('In your next event').closest('section') as HTMLElement
    expect(within(section).getByText('🦞 New Lobster')).toBeTruthy()
    expect(screen.getAllByText('🦞 New Lobster')).toHaveLength(2)
    expect(within(section).getByText(/· 1 New Lobster$/)).toBeTruthy()
  })

  it('hides "In your next event" when you are registered for nothing upcoming', () => {
    h.session = { user: { id: 'p1' } }
    render()
    expect(screen.queryByText('In your next event')).toBeNull()
  })

  it('lists the players in your next event, without you or guests', () => {
    h.session = { user: { id: 'p1' } }
    h.tournaments = [event('e1', '2099-01-10')]
    h.registrations = [reg('p1', 'e1'), reg('p2', 'e1'), reg('g1', 'e1')]
    render()
    const section = screen.getByText('In your next event').closest('section') as HTMLElement
    expect(within(section).getByText(/Grace/)).toBeTruthy()
    expect(within(section).getByText('Not played together yet')).toBeTruthy()
    expect(within(section).queryByText(/Ada/)).toBeNull()
    expect(within(section).queryByText(/Gil/)).toBeNull()
  })
})
