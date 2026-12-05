// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import YourStatsCard, { type YourStats } from './YourStatsCard'

const stats = (overrides: Partial<YourStats> = {}): YourStats => ({
  played: 2,
  won: 1,
  lost: 1,
  winRate: 50,
  pts: 12,
  pointsFor: 12,
  pointsAgainst: 9,
  pointsMatches: 1,
  bestWinStreak: 1,
  nemesis: null,
  bestPartner: null,
  ...overrides,
})

describe('YourStatsCard points line', () => {
  afterEach(cleanup)

  it('shows total points and game diff when a match has points that count', () => {
    render(<YourStatsCard claimedId="p1" myStats={stats()} />)
    expect(screen.getByText('12 total points')).not.toBeNull()
  })

  it('hides the points line when only Mexicano matches were played (EV-D19)', () => {
    render(
      <YourStatsCard
        claimedId="p1"
        myStats={stats({ pts: 0, pointsFor: 0, pointsAgainst: 0, pointsMatches: 0 })}
      />,
    )
    expect(screen.getByText('Played')).not.toBeNull()
    expect(screen.queryByText(/total points/)).toBeNull()
    expect(screen.queryByText(/Game diff/)).toBeNull()
  })
})
