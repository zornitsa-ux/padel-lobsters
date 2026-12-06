// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { renderWithClient } from '../../test/renderWithClient'

const h = vi.hoisted(() => ({
  confirmAndResend: vi.fn(),
  confirm: vi.fn(),
  isAdmin: false,
  leaguesPending: false,
  tournaments: [] as unknown[],
  registrations: [] as unknown[],
  matches: [] as unknown[],
  players: [
    { id: 'p1', name: 'Ada Lovelace', status: 'active', playtomicLevel: 3.5 },
    { id: 'p2', name: 'Ada Byron', status: 'active', playtomicLevel: 2 },
    { id: 'p9', name: 'Anonymous Crab #9', status: 'deleted', playtomicLevel: null },
    { id: 'g1', name: 'Sam', status: 'guest', playtomicLevel: null },
    { id: 'me', name: 'Ann Admin', status: 'active', playtomicLevel: 4 },
  ],
}))

vi.mock('../../context/useApp', () => ({
  useApp: () => ({
    session: { user: { id: 'me', app_metadata: h.isAdmin ? { role: 'admin' } : {} } },
    role: h.isAdmin ? 'admin' : 'player',
    isAdmin: h.isAdmin,
  }),
}))
vi.mock('../players/usePlayers', () => ({
  usePlayers: () => ({ data: h.players, isLoading: false }),
  usePlayerActions: () => ({}),
}))
vi.mock('./usePlayerEditor', () => ({
  usePlayerEditor: () => ({
    openEdit: vi.fn(),
    error: '',
    clearError: vi.fn(),
    formProps: {},
  }),
}))
vi.mock('./useResendInvite', () => ({ useResendInvite: () => h.confirmAndResend }))
vi.mock('./PlayerForm', () => ({ default: () => null }))
vi.mock('./PlayerAdminSection', () => ({
  default: ({
    player,
    onResendInvite,
  }: {
    player: { id: string }
    onResendInvite: (p: { id: string }) => void
  }) => <button onClick={() => onResendInvite(player)}>resend</button>,
}))
vi.mock('../account-deletion/AdminDeleteAccount', () => ({
  default: ({ player }: { player: { name: string } }) => <p>delete account of {player.name}</p>,
}))
vi.mock('../events/useTournaments', () => ({ useTournaments: () => ({ data: h.tournaments }) }))
vi.mock('../events/useMatches', () => ({ useAllMatches: () => ({ data: h.matches }) }))
vi.mock('../events/useRegistrations', () => ({
  useAllRegistrations: () => ({ data: h.registrations }),
}))
vi.mock('../events/kingOfCourt/useTeamResultsByEvent', () => ({
  useTeamResultsByEvent: () => ({ byEvent: new Map(), isPending: false }),
}))
vi.mock('../profile/useProfileRecord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../profile/useProfileRecord')>()),
  usePlayerLeagues: () => ({ leagues: [], isPending: h.leaguesPending }),
}))
vi.mock('../../lib/confirmBus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/confirmBus')>()),
  useConfirm: () => h.confirm,
}))

import PlayerDetailPage from './PlayerDetailPage'

function renderAt(id: string) {
  return renderWithClient(
    <MemoryRouter initialEntries={[`/community/${id}`]}>
      <Routes>
        <Route path="/community/:id" element={<PlayerDetailPage playerId={id} />} />
        <Route path="/community" element={<div>ROSTER</div>} />
        <Route path="/account/profile" element={<div>OWN PROFILE</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  h.isAdmin = false
  h.leaguesPending = false
  h.tournaments = []
  h.registrations = []
  h.matches = []
  h.confirm.mockResolvedValue(true)
})

afterEach(cleanup)

describe('PlayerDetailPage', () => {
  it("offers an admin the member's account deletion, naming the member", () => {
    h.isAdmin = true
    renderAt('p1')

    expect(screen.getByText('delete account of Ada Lovelace')).toBeTruthy()
  })

  it('shows a member no admin section and no account deletion', () => {
    renderAt('p1')
    expect(screen.queryByText(/delete account of/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'resend' })).toBeNull()
  })

  it('waits for the record before showing any numbers', () => {
    h.leaguesPending = true
    renderAt('p1')
    expect(screen.queryByText('Last 3 months')).toBeNull()
  })

  it('sends your own id to your profile', () => {
    h.isAdmin = true
    renderAt('me')
    expect(screen.getByText('OWN PROFILE')).toBeTruthy()
  })

  it('shows you and them, the last 3 months and recent events, with no lists or win %', () => {
    const night = (id: string) => ({
      id,
      name: `Night ${id}`,
      date: '2099-01-01',
      time: '19:00',
      duration: 120,
      status: 'completed',
      format: 'lobster_matching',
      resultsSharedAt: '2026-01-01T00:00:00Z',
    })
    h.tournaments = [
      { ...night('t1'), date: '2026-11-01' },
      { ...night('t2'), status: 'upcoming' },
    ]
    h.registrations = ['me', 'p1', 'p2'].flatMap((playerId) =>
      ['t1', 't2'].map((tournamentId) => ({
        tournamentId,
        playerId,
        status: 'registered',
        noShowAt: null,
      })),
    )
    h.matches = [
      {
        tournamentId: 't1',
        team1Ids: ['me', 'p1'],
        team2Ids: ['p2'],
        score1: 6,
        score2: 2,
        completed: true,
      },
    ]
    renderAt('p1')
    const shared = screen.getByRole('list', { name: 'You and them' })
    expect(shared.textContent).toMatch(/1 event together/)
    expect(shared.textContent).toMatch(/partners in 1 match/)
    expect(shared.textContent).toMatch(/Next together: Night t2/)
    expect(screen.getByText('Last 3 months')).toBeTruthy()
    expect(screen.getByText('Wins and losses show from 10 matches.')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Recent events' }).textContent).toMatch(/Night t1/)
    for (const gone of [/Partners$/, /Opponents/, /Head to head/i, /%/, /Message/]) {
      expect(screen.queryByText(gone)).toBeNull()
    }
  })

  it('shows the player under the standard header with a way back', () => {
    renderAt('p1')
    expect(screen.getByRole('heading', { name: 'Ada L' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Community/ }).getAttribute('href')).toBe('/community')
    expect(screen.getByText('3.5')).toBeTruthy()
    const hero = screen.getByText('Ada Lovelace').closest('.card')
    expect(hero?.textContent).toMatch(/^\S{0,2}Ada Lovelace3\.5$/)
  })

  it('shows a deleted account as its name and nothing else, even to an admin', () => {
    h.isAdmin = true
    renderAt('p9')
    expect(screen.getByRole('heading', { name: 'Anonymous Crab #9' })).toBeTruthy()
    expect(screen.getByText('This account was deleted.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('shows a guest as their name and nothing else (EV13)', () => {
    h.isAdmin = true
    renderAt('g1')
    expect(screen.getByRole('heading', { name: 'Sam' })).toBeTruthy()
    expect(screen.getByText('Guests have no profile.')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('explains when the player does not exist', () => {
    renderAt('missing')
    expect(screen.getByText('This player could not be found.')).toBeTruthy()
  })

  it('shows the sent dialog only after the admin confirms the resend', async () => {
    h.isAdmin = true
    h.confirmAndResend.mockResolvedValue({ sent: true, email: 'ada@example.com' })
    renderAt('p1')
    fireEvent.click(screen.getByText('resend'))
    await waitFor(() => expect(screen.getByText('Invite sent')).toBeTruthy())
    expect(screen.getByText('ada@example.com')).toBeTruthy()
  })

  it('shows nothing when the admin cancels the resend', async () => {
    h.isAdmin = true
    h.confirmAndResend.mockResolvedValue({ sent: false })
    renderAt('p1')
    fireEvent.click(screen.getByText('resend'))
    await waitFor(() => expect(h.confirmAndResend).toHaveBeenCalled())
    expect(screen.queryByText('Invite sent')).toBeNull()
  })

  it('explains a player with no email on file', async () => {
    h.isAdmin = true
    h.confirmAndResend.mockRejectedValue(new Error('player has no email'))
    renderAt('p1')
    fireEvent.click(screen.getByText('resend'))
    await waitFor(() => expect(screen.getByText(/no email on file/i)).toBeTruthy())
  })
})
