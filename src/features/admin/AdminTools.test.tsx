// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, waitFor, cleanup } from '@testing-library/react'
import { renderWithClient } from '../../test/renderWithClient'
import { mockSupabase } from '../../test/mockSupabase'
import type { MerchInterest } from '../merch/merchSchemas'

const h = vi.hoisted(() => ({ fetchMerchInterests: vi.fn(), fetchMerchItems: vi.fn() }))

let mockTournaments: unknown[] = []
let mockRegistrations: unknown[] = []
let mockMatches: unknown[] = []

vi.mock('../merch/merchQueries', () => h)
vi.mock('../../supabase', () => mockSupabase())
vi.mock('../../context/useApp', () => ({
  useApp: () => ({
    session: { user: { app_metadata: { role: 'admin' } } },
    role: 'admin',
    isAdmin: true,
  }),
}))
vi.mock('../events/useTournaments', () => ({ useTournaments: () => ({ data: mockTournaments }) }))
vi.mock('../players/usePlayers', () => ({ usePlayers: () => ({ data: [] }) }))
vi.mock('../events/useRegistrations', () => ({
  useAllRegistrations: () => ({ data: mockRegistrations }),
}))
vi.mock('../events/useMatches', () => ({ useAllMatches: () => ({ data: mockMatches }) }))

import { MemoryRouter } from 'react-router-dom'
import AdminTools from './AdminTools'

// PageHeader calls useLocation().
const renderAdminTools = (onNavigate?: (destination: string, target?: unknown) => void) =>
  renderWithClient(
    <MemoryRouter>
      <AdminTools onNavigate={onNavigate} />
    </MemoryRouter>,
  )

const LAST_CHECK_KEY = 'pl_merch_last_checked'

const order = (id: number, createdAt: string): MerchInterest =>
  ({
    id,
    created_at: createdAt,
    status: 'ordered',
    customName: '',
    playerId: 'p1',
  }) as MerchInterest

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mockTournaments = []
  mockRegistrations = []
  mockMatches = []
  h.fetchMerchItems.mockResolvedValue([])
})

afterEach(cleanup)

// Regression: the badge used to be fed by a `head: true` count query whose
// response carries no rows, so `data.length` was always 0 and it never showed.
describe('AdminTools new-orders badge', () => {
  it('counts the orders created since the last check', async () => {
    localStorage.setItem(LAST_CHECK_KEY, '2026-07-01T00:00:00.000Z')
    h.fetchMerchInterests.mockResolvedValue([
      order(1, '2026-06-30T12:00:00.000Z'),
      order(2, '2026-07-02T12:00:00.000Z'),
      order(3, '2026-07-03T12:00:00.000Z'),
    ])

    renderAdminTools()

    expect(await screen.findByRole('button', { name: '2 new merch orders' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Needs attention' })).toBeTruthy()
  })

  it('singularises a count of one', async () => {
    localStorage.setItem(LAST_CHECK_KEY, '2026-07-01T00:00:00.000Z')
    h.fetchMerchInterests.mockResolvedValue([order(1, '2026-07-02T12:00:00.000Z')])

    renderAdminTools()

    expect(await screen.findByText('1 new merch order')).toBeTruthy()
  })

  it('counts every order when there is no last-check timestamp', async () => {
    h.fetchMerchInterests.mockResolvedValue([
      order(1, '2020-01-01T00:00:00.000Z'),
      order(2, '2026-07-02T12:00:00.000Z'),
    ])

    renderAdminTools()

    expect(await screen.findByText('2 new merch orders')).toBeTruthy()
  })

  it('hides the alert when nothing is new', async () => {
    localStorage.setItem(LAST_CHECK_KEY, '2026-07-10T00:00:00.000Z')
    h.fetchMerchInterests.mockResolvedValue([order(1, '2026-07-02T12:00:00.000Z')])

    renderAdminTools()

    await waitFor(() => expect(h.fetchMerchInterests).toHaveBeenCalled())
    expect(screen.queryByText(/new merch order/)).toBeNull()
  })
})

describe('AdminTools unpaid registrations row', () => {
  it("opens the next event's payments", async () => {
    const event = { id: 't1', date: '2099-01-01', status: 'upcoming' }
    mockTournaments = [event]
    mockRegistrations = [{ tournamentId: 't1', status: 'registered', paymentStatus: 'unpaid' }]
    h.fetchMerchInterests.mockResolvedValue([])
    const onNavigate = vi.fn()

    renderAdminTools(onNavigate)
    fireEvent.click(await screen.findByRole('button', { name: /unpaid registration/ }))

    expect(onNavigate).toHaveBeenCalledWith('payments', event)
  })
})

describe('AdminTools events not wrapped up', () => {
  const past = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    status: 'upcoming',
    format: 'lobster_matching',
    date: '2025-07-26',
    time: '19:00',
    duration: 120,
    resultsSharedAt: null,
    ...over,
  })
  const scored = (tournamentId: string) => ({ tournamentId, completed: true, score1: 6, score2: 3 })

  it('lists one row per event, newest first, linking to its run of show', async () => {
    mockTournaments = [
      past('older', { date: '2025-07-12' }),
      past('newer', { status: 'completed' }),
      past('kotc', { format: 'king_of_court' }),
    ]
    mockMatches = [scored('newer')]
    h.fetchMerchInterests.mockResolvedValue([])

    renderAdminTools()

    const rows = await screen.findAllByRole('link', { name: /Americano/ })
    expect(rows.map((row) => row.textContent)).toEqual([
      '26 Jul Americano - Lobster MatchingReveal the results',
      '12 Jul Americano - Lobster MatchingEnter scores',
    ])
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/events/newer/manage',
      '/events/older/manage',
    ])
    expect(screen.queryByRole('link', { name: /King of the Court/ })).toBeNull()
  })

  it('puts them above the merch row', async () => {
    mockTournaments = [past('a')]
    h.fetchMerchInterests.mockResolvedValue([order(1, '2026-07-02T12:00:00.000Z')])

    renderAdminTools()

    const merch = await screen.findByRole('button', { name: '1 new merch order' })
    const event = screen.getByRole('link', { name: /Americano/ })
    expect(event.compareDocumentPosition(merch) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('never lists a finished signup-only event: it has no to-dos (EV-D9)', async () => {
    mockTournaments = [past('signup', { format: 'signup_only' })]
    h.fetchMerchInterests.mockResolvedValue([])

    renderAdminTools()

    await waitFor(() => expect(h.fetchMerchInterests).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).toBeNull()
  })

  it('shows no section when every event is wrapped up', async () => {
    mockTournaments = [
      past('done', { status: 'completed', resultsSharedAt: '2025-07-27T10:00:00Z' }),
    ]
    mockMatches = [scored('done')]
    h.fetchMerchInterests.mockResolvedValue([])

    renderAdminTools()

    await waitFor(() => expect(h.fetchMerchInterests).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).toBeNull()
  })
})
