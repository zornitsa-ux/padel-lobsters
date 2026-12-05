// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import RecentlyCompletedBanners from './RecentlyCompletedBanners'
import { mkMatch, mkRegistration } from '../../test/factories'

afterEach(cleanup)

const players = [
  { id: 'p1', name: 'Ada Lovelace' },
  { id: 'p2', name: 'Grace Hopper' },
]

const matches = [
  mkMatch({
    id: 'm1',
    completed: true,
    score1: 21,
    score2: 10,
    team1Ids: ['p1'],
    team2Ids: ['p2'],
  }),
]

const registrations = [
  mkRegistration({ id: 'r1', playerId: 'p1', status: 'registered' }),
  mkRegistration({ id: 'r2', playerId: 'p2', status: 'registered' }),
]

const renderBanners = ({
  isAdmin,
  resultsSharedAt,
}: {
  isAdmin: boolean
  resultsSharedAt: string | null
}) =>
  render(
    <RecentlyCompletedBanners
      recentlyCompleted={[
        {
          id: 't1',
          name: 'Saturday Lobster',
          status: 'completed',
          resultsSharedAt,
          format: 'lobster_matching',
        },
      ]}
      getTournamentMatches={() => matches}
      getTournamentRegistrations={() => registrations}
      players={players}
      teamResults={new Map()}
      isAdmin={isAdmin}
      onNavigate={vi.fn()}
    />,
  )

describe('RecentlyCompletedBanners — results withheld (D-029)', () => {
  it('hides the winner from a non-admin while pending reveal', () => {
    renderBanners({ isAdmin: false, resultsSharedAt: null })

    expect(screen.getByText(/results pending/i)).toBeTruthy()
    expect(screen.queryByText(/winner/i)).toBeNull()
    expect(screen.getByRole('button', { name: /view matches/i })).toBeTruthy()
  })

  it('shows the winner to an admin even while pending reveal', () => {
    renderBanners({ isAdmin: true, resultsSharedAt: null })

    expect(screen.getByText(/winner/i)).toBeTruthy()
    expect(screen.queryByText(/results pending/i)).toBeNull()
  })

  it('shows the winner to a non-admin once revealed', () => {
    renderBanners({ isAdmin: false, resultsSharedAt: '2026-07-25T00:00:00Z' })

    expect(screen.getByText(/winner/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /see full results/i })).toBeTruthy()
  })
})

describe('RecentlyCompletedBanners — King of the Court', () => {
  const kotc = {
    id: 'k1',
    name: 'King Sunday',
    status: 'upcoming',
    resultsSharedAt: null,
    format: 'king_of_court',
  }
  const renderKotc = (teamResults: Map<string, unknown[]> | null) => {
    const onNavigate = vi.fn()
    render(
      <RecentlyCompletedBanners
        recentlyCompleted={[kotc]}
        getTournamentMatches={() => []}
        getTournamentRegistrations={() => registrations}
        players={players}
        teamResults={teamResults as never}
        isAdmin={false}
        onNavigate={onNavigate}
      />,
    )
    return onNavigate
  }

  it('names the winning team with no reveal step (D-026)', () => {
    const onNavigate = renderKotc(
      new Map([['k1', [{ teamId: 'tm1', playerIds: ['p1', 'p2'], finalRank: 1, move: null }]]]),
    )

    expect(screen.getByText('Ada Lovelace & Grace Hopper')).toBeTruthy()
    screen.getByRole('button', { name: 'See Full Results' }).click()
    expect(onNavigate).toHaveBeenCalledWith('scores', kotc)
  })

  it('names the Biggest climber (D-028)', () => {
    const move = { startCourtIndex: 2, finalCourtIndex: 0, gained: 2 }
    renderKotc(new Map([['k1', [{ teamId: 'tm1', playerIds: ['p1', 'p2'], finalRank: 1, move }]]]))

    expect(screen.getByText(/Biggest climber/).textContent).toBe(
      '🚀 Biggest climber: Ada Lovelace & Grace Hopper (↑2)',
    )
  })

  it('holds the banner back while the teams load', () => {
    renderKotc(null)

    expect(screen.queryByText('King Sunday')).toBeNull()
  })

  it('links to the event when no standings were saved', () => {
    const onNavigate = renderKotc(
      new Map([['k1', [{ teamId: 'tm1', playerIds: ['p1', 'p2'], finalRank: null, move: null }]]]),
    )

    expect(screen.queryByText(/winner/i)).toBeNull()
    expect(screen.queryByText(/pending/i)).toBeNull()
    screen.getByRole('button', { name: 'View Event' }).click()
    expect(onNavigate).toHaveBeenCalledWith('registration', kotc)
  })
})

describe('RecentlyCompletedBanners — signup only (EV-D9)', () => {
  it('celebrates nothing for an event with no results', () => {
    const { container } = render(
      <RecentlyCompletedBanners
        recentlyCompleted={[
          {
            id: 's1',
            name: 'Friday session',
            status: 'upcoming',
            resultsSharedAt: null,
            format: 'signup_only',
          },
        ]}
        getTournamentMatches={() => []}
        getTournamentRegistrations={() => registrations}
        players={players}
        teamResults={new Map()}
        isAdmin
        onNavigate={vi.fn()}
      />,
    )
    expect(container.textContent).toBe('')
  })
})

describe('RecentlyCompletedBanners — the final ranking (EV-D13)', () => {
  it('names a sub who won, not the no-show they replaced (#240)', () => {
    render(
      <RecentlyCompletedBanners
        recentlyCompleted={[
          {
            id: 't1',
            name: 'Saturday Lobster',
            status: 'completed',
            resultsSharedAt: '2026-07-25T00:00:00Z',
            format: 'lobster_matching',
          },
        ]}
        getTournamentMatches={() => [
          mkMatch({
            id: 'm1',
            completed: true,
            score1: 21,
            score2: 10,
            team1Ids: ['sub'],
            team2Ids: ['p2'],
          }),
        ]}
        getTournamentRegistrations={() => [
          mkRegistration({ id: 'r1', playerId: 'p1', noShowAt: '2026-07-24T19:30:00Z' }),
          mkRegistration({ id: 'r2', playerId: 'p2' }),
        ]}
        players={[...players, { id: 'sub', name: 'Katherine Johnson' }]}
        teamResults={new Map()}
        isAdmin={false}
        onNavigate={vi.fn()}
      />,
    )

    expect(screen.getByText('Katherine Johnson')).toBeTruthy()
  })
})

describe('RecentlyCompletedBanners — a winner not in the player list', () => {
  it('names nobody rather than the runner-up', () => {
    render(
      <RecentlyCompletedBanners
        recentlyCompleted={[
          {
            id: 't1',
            name: 'Saturday Lobster',
            status: 'completed',
            resultsSharedAt: '2026-07-25T00:00:00Z',
            format: 'lobster_matching',
          },
        ]}
        getTournamentMatches={() => matches}
        getTournamentRegistrations={() => registrations}
        players={players.filter((p) => p.id !== 'p1')}
        teamResults={new Map()}
        isAdmin={false}
        onNavigate={vi.fn()}
      />,
    )

    expect(screen.queryByText(/winner/i)).toBeNull()
  })
})

describe('RecentlyCompletedBanners — a shared first (C-14)', () => {
  it('names everyone sharing first place in a Mexicano', () => {
    const four = [
      ...players,
      { id: 'p3', name: 'Katherine Johnson' },
      { id: 'p4', name: 'Margaret Hamilton' },
    ]
    // p1 and p3 win their matches 16–8 and never meet.
    const tied = [
      mkMatch({
        id: 'm1',
        completed: true,
        score1: 16,
        score2: 8,
        team1Ids: ['p1'],
        team2Ids: ['p2'],
      }),
      mkMatch({
        id: 'm2',
        completed: true,
        score1: 16,
        score2: 8,
        team1Ids: ['p3'],
        team2Ids: ['p4'],
      }),
    ]
    render(
      <RecentlyCompletedBanners
        recentlyCompleted={[
          {
            id: 't1',
            name: 'Mexicano Night',
            status: 'upcoming',
            resultsSharedAt: null,
            format: 'mexicano',
          },
        ]}
        getTournamentMatches={() => tied}
        getTournamentRegistrations={() => []}
        players={four}
        teamResults={new Map()}
        isAdmin={false}
        onNavigate={vi.fn()}
      />,
    )

    expect(screen.getByText(/Winners:/)).toBeTruthy()
    expect(screen.getByText('Ada Lovelace & Katherine Johnson')).toBeTruthy()
  })
})
