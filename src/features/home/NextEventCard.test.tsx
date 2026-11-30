// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { renderWithClient } from '../../test/renderWithClient'
import { normaliseTournaments } from '../../lib/normalise'
import NextEventCard from './NextEventCard'

const card = (format: string) => {
  const [upcoming] = normaliseTournaments([
    { id: 'evt-1', name: 'Friday session', date: '2099-11-15', status: 'upcoming', format },
  ])
  renderWithClient(
    <MemoryRouter>
      <NextEventCard
        upcoming={upcoming}
        isAdmin={false}
        claimedId={null}
        isRegistered={false}
        onNavigate={vi.fn()}
        formatDate={(d) => d ?? ''}
      />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('NextEventCard', () => {
  it('links to the schedule of an event that has one', () => {
    card('lobster_matching')
    expect(screen.getByRole('button', { name: 'Schedule' })).toBeTruthy()
  })

  it('offers no schedule for a signup-only event (EV-D9)', () => {
    card('signup_only')
    expect(screen.queryByRole('button', { name: 'Schedule' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Registrations' })).toBeTruthy()
  })
})
