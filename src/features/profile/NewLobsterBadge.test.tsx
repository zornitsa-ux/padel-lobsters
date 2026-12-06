// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import RegisteredSection from '../events/registration/RegisteredSection'
import ScheduleRounds from '../matchmaking/ui/ScheduleRounds'
import type { ScheduleRun } from '../matchmaking/domain/types'
import { normalisePlayers } from '../../lib/normalise'
import { mkRegistration } from '../../test/factories'
import { ProfileHeader } from './ProfileHeader'

// Invented players. The New Lobster marker where people meet (DESIGN §5).
const players = normalisePlayers([
  { id: 'p1', name: 'Ada New', playtomic_level: 2.5, status: 'active' },
  { id: 'p2', name: 'Bea Regular', playtomic_level: 3, status: 'active' },
])
const byId = (id: string | null | undefined) => players.find((p) => p.id === id)

afterEach(cleanup)

const section = ({ isAdmin }: { isAdmin: boolean }) =>
  render(
    <RegisteredSection
      isNew={(id) => id === 'p1'}
      locked={false}
      getPlayer={byId}
      registered={[
        mkRegistration({ id: 'r1', playerId: 'p1', paymentStatus: 'unpaid' }),
        mkRegistration({ id: 'r2', playerId: 'p2', paymentStatus: 'unpaid' }),
      ]}
      maxPlayers={16}
      isAdmin={isAdmin}
      displayName={(p: { name: string }) => p.name}
      onCancelRegistration={() => {}}
      pendingByFromPlayerId={new Map()}
      respondingTo={null}
      onOpenShareModal={() => {}}
      onAdminCancelTransfer={() => {}}
      onStartTransfer={() => {}}
    />,
  )

describe('the New Lobster marker', () => {
  it('shows on the event list, for members and admins, on the first-timer only', () => {
    section({ isAdmin: false })
    expect(screen.getAllByText('🦞 New Lobster')).toHaveLength(1)
    cleanup()
    section({ isAdmin: true })
    expect(screen.getAllByText('🦞 New Lobster')).toHaveLength(1)
  })

  it('shows on the profile header with "First event, say hi!"', () => {
    render(<ProfileHeader player={{ ...players[0], name: 'Ada New' }} isNew />)
    expect(screen.getByText('🦞 New Lobster')).toBeTruthy()
    expect(screen.getByText('First event, say hi!')).toBeTruthy()
  })

  it('shows nothing on the profile header of a member who has played', () => {
    render(<ProfileHeader player={{ ...players[1], name: 'Bea Regular' }} />)
    expect(screen.queryByText('🦞 New Lobster')).toBeNull()
  })

  it('marks the first-timer in the admin draw, with a key', () => {
    const input = (playerId: string) => ({
      playerId,
      name: `Player ${playerId}`,
      mu: 3,
      sigma: 0.3,
      isLeftHanded: false,
      gender: 'unknown' as const,
    })
    const rounds = [
      {
        courts: [
          {
            players: ['a', 'b', 'c', 'd'].map(input),
            teams: [
              ['a', 'b'],
              ['c', 'd'],
            ],
            teamSums: [6, 6],
            courtSpread: 0,
            flags: [],
          },
        ],
        sitters: [],
      },
    ] as unknown as ScheduleRun['rounds']
    render(<ScheduleRounds rounds={rounds} newIds={new Set(['c'])} />)
    expect(screen.getAllByTitle('New Lobster: first event')).toHaveLength(1)
    expect(screen.getByText(/New Lobster: first event/)).toBeTruthy()
  })
})
