// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { renderWithClient } from '../test/renderWithClient'
import { atLock } from '../test/clock'

const mockRespond = vi.fn()
let eventDate = '2099-06-01'

vi.mock('../context/useApp', () => ({
  useApp: () => ({
    session: { user: { id: 'p2' } },
    logout: vi.fn(),
    sessionSettled: true,
    isAdmin: false,
  }),
}))
vi.mock('../lib/confirmBus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/confirmBus')>()),
  useConfirm: () => vi.fn(),
}))
vi.mock('../features/events/useTournaments', () => ({
  useTournaments: () => ({ data: [{ id: 't1', name: 'Social', date: eventDate, time: '19:00' }] }),
}))
vi.mock('../features/players/usePlayers', () => ({
  usePlayers: () => ({
    data: [
      { id: 'p1', name: 'Alma Reyes' },
      { id: 'p2', name: 'Bob Stone' },
    ],
  }),
}))
vi.mock('../features/events/useTransfers', () => ({
  useTransfers: () => ({
    data: [
      { id: 'x1', status: 'pending', tournamentId: 't1', fromPlayerId: 'p1', toPlayerId: 'p2' },
    ],
    isPending: false,
    isError: false,
  }),
  useTransferActions: () => ({ respondToTransfer: mockRespond }),
}))

const TransferAccept = (await import('./TransferAccept')).default

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('TransferAccept and the lock (EV-D12)', () => {
  it('offers Accept and Decline before the lock', () => {
    eventDate = '2099-06-01'
    renderWithClient(<TransferAccept transferId="x1" onNavigate={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Accept transfer' })).toBeTruthy()
  })

  it('says transfers are closed from the lock, with nothing to answer', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(atLock({ tournament: { date: eventDate, time: '19:00' } }))
    renderWithClient(<TransferAccept transferId="x1" onNavigate={vi.fn()} />)

    expect(screen.getByText(/transfers are closed for this event/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Accept transfer' })).toBeNull()
    expect(screen.queryByRole('button', { name: /decline/i })).toBeNull()
  })
})
