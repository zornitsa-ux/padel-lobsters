// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import { renderWithClient } from '../../test/renderWithClient'
import { mockSupabase } from '../../test/mockSupabase'

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }))
vi.mock('../matchmaking/generateSchedule.service', () => ({ fetchMmRatings: vi.fn() }))
vi.mock('../../supabase', () => mockSupabase({ rpc: mockRpc }))

import { fetchMmRatings } from '../matchmaking/generateSchedule.service'
import PlayerProfile from './PlayerProfile'

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const player = { id: 'p1', name: 'Ada Lovelace', playtomicLevel: 3.5 }

const drawer = (isAdmin: boolean) => (
  <PlayerProfile
    player={player}
    matches={[]}
    tournaments={[]}
    registrations={[]}
    isAdmin={isAdmin}
    onNavigate={() => {}}
    onEdit={() => {}}
    onResendInvite={() => {}}
  />
)

beforeEach(() => {
  vi.clearAllMocks()
  asMock(fetchMmRatings).mockResolvedValue({ p1: { mu: 3.9, sigma: 0.45 } })
  mockRpc.mockResolvedValue({
    data: [{ id: 'p1', email: 'ada@example.com', phone: '+3161234567', birthday: null }],
    error: null,
  })
})

describe('PlayerProfile level rows', () => {
  // `globals` is off in vite.config.js, so RTL's auto-cleanup never registers.
  afterEach(cleanup)

  it('shows the learned level and its gap to the Playtomic level for admins', async () => {
    renderWithClient(drawer(true))

    await waitFor(() => expect(screen.getByText('3.90')).toBeTruthy())
    expect(screen.getByText(/\+0\.40 vs Playtomic/)).toBeTruthy()
    expect(screen.getByText('±0.45')).toBeTruthy()
    expect(screen.getByText('3.5')).toBeTruthy()
  })

  it('never fetches learned ratings for non-admins', async () => {
    renderWithClient(drawer(false))

    await waitFor(() => expect(screen.getByText('3.5')).toBeTruthy())
    expect(fetchMmRatings).not.toHaveBeenCalled()
    expect(screen.queryByText(/vs Playtomic/)).toBeNull()
  })
})

describe('PlayerProfile — contact details reveal', () => {
  afterEach(cleanup)

  it('fetches nothing until the admin taps "Show contact details"', async () => {
    renderWithClient(drawer(true))
    await waitFor(() => expect(screen.getByText('3.90')).toBeTruthy()) // wait for mm ratings to settle
    expect(mockRpc).not.toHaveBeenCalled()
    expect(screen.queryByText(/ada@example\.com/)).toBeNull()
  })

  it('reveals email/phone after tapping the button, and Hide clears them', async () => {
    renderWithClient(drawer(true))
    fireEvent.click(screen.getByRole('button', { name: /show contact details/i }))

    await waitFor(() => expect(screen.getByText(/ada@example\.com/)).toBeTruthy())
    expect(screen.getByText(/\+3161234567/)).toBeTruthy()
    expect(mockRpc).toHaveBeenCalledWith('admin_get_player_pii', { input_target_id: 'p1' })

    fireEvent.click(screen.getByRole('button', { name: /hide/i }))
    expect(screen.queryByText(/ada@example\.com/)).toBeNull()
    expect(screen.getByRole('button', { name: /show contact details/i })).toBeTruthy()
  })

  it('shows a retryable error instead of blanks when the read fails', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    renderWithClient(drawer(true))
    fireEvent.click(screen.getByRole('button', { name: /show contact details/i }))

    await waitFor(() => expect(screen.getByText(/couldn't load contact details/i)).toBeTruthy())
    expect(screen.queryByText(/ada@example\.com/)).toBeNull()

    mockRpc.mockResolvedValueOnce({
      data: [{ id: 'p1', email: 'ada@example.com', phone: '', birthday: null }],
      error: null,
    })
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    await waitFor(() => expect(screen.getByText(/ada@example\.com/)).toBeTruthy())
  })

  it('never fetches contact details for non-admins', async () => {
    renderWithClient(drawer(false))
    await waitFor(() => expect(screen.getByText('3.5')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /show contact details/i })).toBeNull()
    expect(mockRpc).not.toHaveBeenCalled()
  })
})

describe('PlayerProfile — what others see of the record', () => {
  afterEach(cleanup)

  it('keeps the record but shows no partner or opponent records', async () => {
    const match = { completed: true, tournamentId: 't1', team1Ids: ['p1', 'p2'], team2Ids: ['p3'] }
    const matches = [
      { ...match, score1: 3, score2: 6 },
      { ...match, score1: 6, score2: 2 },
    ]
    renderWithClient(
      <PlayerProfile
        player={player}
        matches={matches}
        tournaments={[{ id: 't1', date: '2026-11-01' }]}
        registrations={[]}
        isAdmin={false}
        onEdit={() => {}}
        onResendInvite={() => {}}
      />,
    )

    await waitFor(() => expect(screen.getByText(/2 played · 1W 1L/)).toBeTruthy())
    for (const gone of [/Nemesis/, /Best partner/, /Jinx partner/, /Head to Head/i, /vs /]) {
      expect(screen.queryByText(gone)).toBeNull()
    }
  })

  it('shows no birthday, even on a player row that still carries one', () => {
    const withBirthday = { ...player, birthday: '1990-03-14', birthday_month: 3, birthday_day: 14 }
    renderWithClient(
      <PlayerProfile
        player={withBirthday}
        matches={[]}
        tournaments={[]}
        registrations={[]}
        isAdmin={false}
        onEdit={() => {}}
        onResendInvite={() => {}}
      />,
    )

    expect(screen.queryByText(/🎂/)).toBeNull()
    expect(screen.queryByText(/14 Mar/)).toBeNull()
  })
})
