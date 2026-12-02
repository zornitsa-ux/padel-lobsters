// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderWithClient } from '../../test/renderWithClient'
import { normaliseTournaments } from '../../lib/normalise'
import { atLock, beforeLock } from '../../test/clock'

vi.mock('./useRegistrations', () => ({ useRegistrations: () => ({ data: [] }) }))
vi.mock('../../context/useApp', () => ({ useApp: () => ({ isAdmin: false, session: null }) }))

const { default: UpcomingEventCard } = await import('./UpcomingEventCard')

const card = (format: string, date = '2099-11-15') => {
  const [t] = normaliseTournaments([
    { id: 'evt-1', name: 'Friday session', date, time: '19:00', status: 'upcoming', format },
  ])
  renderWithClient(
    <MemoryRouter>
      <UpcomingEventCard
        t={t}
        isAdmin={false}
        transfers={[]}
        onNavigate={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onOpenTransfers={vi.fn()}
        updateTournament={vi.fn()}
      />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('UpcomingEventCard', () => {
  it('names the format and links to the schedule', () => {
    card('lobster_matching')
    expect(screen.getByText('Americano - Lobster Matching')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Schedule' })).toBeTruthy()
  })

  it('has no format line and no schedule for a signup-only event (EV-D9)', () => {
    card('signup_only')
    expect(screen.queryByText(/Format:/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Schedule' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Registrations' })).toBeTruthy()
  })

  it('says when registration closes, and invites signups until then (EV-D12)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(beforeLock({ tournament: { date: '2026-06-10', time: '19:00' } }))
    card('lobster_matching', '2026-06-10')
    expect(screen.getByText('Registration closes Wed 10 Jun, 07:00')).toBeTruthy()
    expect(screen.getByText('Spots open — sign up now!')).toBeTruthy()
  })

  it('says registration closed from the lock, with no invite to sign up', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(atLock({ tournament: { date: '2026-06-10', time: '19:00' } }))
    card('lobster_matching', '2026-06-10')
    expect(screen.getByText('Registration closed')).toBeTruthy()
    expect(screen.queryByText('Spots open — sign up now!')).toBeNull()
  })
})
