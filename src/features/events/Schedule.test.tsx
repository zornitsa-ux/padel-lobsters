// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { createWrapper, renderWithClient } from '../../test/renderWithClient'
import { mockSupabase } from '../../test/mockSupabase'
import type { NormalisedTournament } from '../../lib/normalise'

// D-028: V2 is the only generator, with no settings flag in the picture. These
// tests pin the routing decision (`isAdmin` alone — format must not gate it) and
// the absence of the retired Glicko surfaces. The V2 container itself is a
// sentinel — its own behaviour is covered by MatchmakingContainer.test.tsx.
//
// Finish / reveal / rating-review are no longer Schedule's — they moved to
// RunOfShow (see RunOfShow.test.tsx) via useEventLifecycle.
const { mockUseMmRatings, mockSaveRound, mockRuns } = vi.hoisted(() => ({
  mockUseMmRatings: vi.fn(),
  mockSaveRound: vi.fn(),
  mockRuns: vi.fn(),
}))

vi.mock('../../context/useApp', () => ({
  useApp: () => fixtureAuth(mockSession),
}))
vi.mock('../players/usePlayers', () => ({
  usePlayers: () => ({ data: players }),
}))
vi.mock('./useMatches', () => ({
  useMatches: () => ({ data: savedMatches }),
  useAllMatches: () => ({ data: [] }),
  useMatchActions: () => ({ saveMatches: vi.fn(), updateMatch: vi.fn() }),
}))
vi.mock('./useRegistrations', () => ({
  useRegistrations: () => ({
    isError: registrationsFailed,
    data: registrationsLoaded
      ? players.map((p) => ({ playerId: p.id, status: 'registered' }))
      : undefined,
  }),
}))
vi.mock('./useTournamentSync', () => ({ useTournamentSync: vi.fn() }))
vi.mock('./ScoreEntry', () => ({ default: () => <div data-testid="score-entry" /> }))
vi.mock('../matchmaking/useMatchmaking', () => ({
  useMmRatings: mockUseMmRatings,
}))
vi.mock('../matchmaking/MatchmakingContainer', () => ({
  default: () => <div data-testid="v2-matchmaking" />,
}))
vi.mock('./mexicano/useMexicanoRounds', () => ({
  useMexicanoRuns: mockRuns,
  useSaveMexicanoRound: () => ({
    mutate: mockSaveRound,
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
}))
vi.mock('../../supabase', () => mockSupabase())
vi.mock('./kingOfCourt/KingOfCourtAdmin', () => ({
  default: () => <div data-testid="kotc-admin" />,
}))
vi.mock('./kingOfCourt/KingOfCourtPlayerSchedule', () => ({
  default: () => <div data-testid="kotc-player" />,
}))

import Schedule from './Schedule'
import { TEAM_EVENT_NOTE } from './schedule/ScheduleGeneratorControls'
import { useTournamentSync } from './useTournamentSync'
import { fixtureAuth } from '../../test/sessions'

const players = Array.from({ length: 8 }, (_, i) => ({
  id: `p${i}`,
  name: `Player ${i}`,
  playtomicLevel: 3 + (i % 4) * 0.25,
  isLeftHanded: false,
  gender: i % 2 === 0 ? 'male' : 'female',
}))

let mockSession: unknown = { user: { app_metadata: { role: 'admin' } } }
let savedMatches: unknown[] | undefined = []
let registrationsLoaded = true
let registrationsFailed = false

const lobsterEvent = {
  id: 't1',
  format: 'lobster_matching',
  genderMode: 'mixed',
  duration: 90,
  courts: [{ name: 'C1' }, { name: 'C2' }],
  status: 'upcoming',
}

// Fixtures are minimal event stubs — Schedule reads only a handful of fields,
// so they are cast at this one boundary rather than filled out in full.
const renderSchedule = (tournament: Record<string, unknown>) =>
  renderWithClient(
    <Schedule tournament={tournament as unknown as NormalisedTournament} onNavigate={vi.fn()} />,
  )

const legacyGenerateButton = () => screen.queryByRole('button', { name: /generate pairings/i })

beforeEach(() => {
  vi.clearAllMocks()
  mockUseMmRatings.mockReturnValue({ data: {} })
  mockRuns.mockReturnValue({ data: [], isError: false })
  mockSession = { user: { app_metadata: { role: 'admin' } } }
  savedMatches = []
  registrationsLoaded = true
  registrationsFailed = false
})

afterEach(cleanup)

describe('Schedule — V2 routing without a rollout flag (D-028)', () => {
  it('serves a Lobster event to an admin with the V2 matchmaker', () => {
    renderSchedule(lobsterEvent)

    expect(screen.getByTestId('v2-matchmaking')).toBeTruthy()
    expect(legacyGenerateButton()).toBeNull()
  })

  it('shows the seeding console instead of any generator on King of the Court', () => {
    renderSchedule({ ...lobsterEvent, format: 'king_of_court', entryMode: 'team' })

    expect(screen.getByTestId('kotc-admin')).toBeTruthy()
    expect(screen.queryByTestId('v2-matchmaking')).toBeNull()
    expect(legacyGenerateButton()).toBeNull()
    expect(vi.mocked(useTournamentSync)).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false }),
    )
  })

  it('shows players the starting courts view on King of the Court', () => {
    mockSession = { user: { app_metadata: { role: 'player' } } }
    renderSchedule({ ...lobsterEvent, format: 'king_of_court', entryMode: 'team' })

    expect(screen.getByTestId('kotc-player')).toBeTruthy()
    expect(screen.queryByTestId('kotc-admin')).toBeNull()
    expect(screen.queryByText('No schedule generated yet')).toBeNull()
  })

  it('keeps the generator off any other team event', () => {
    renderSchedule({ ...lobsterEvent, entryMode: 'team' })

    expect(screen.queryByTestId('kotc-admin')).toBeNull()
    expect(screen.queryByTestId('v2-matchmaking')).toBeNull()
    expect(screen.getByText(TEAM_EVENT_NOTE)).toBeTruthy()
  })

  it('reads learned priors only on the V2 path', () => {
    renderSchedule(lobsterEvent)
    expect(mockUseMmRatings).toHaveBeenCalledWith({ enabled: true })

    cleanup()
    mockSession = { user: { app_metadata: { role: 'player' } } }
    renderSchedule(lobsterEvent)
    // Non-admins must not fire the admin-gated RPC.
    expect(mockUseMmRatings).toHaveBeenLastCalledWith({ enabled: false })
  })

  it('shows no generator at all to a non-admin', () => {
    mockSession = { user: { app_metadata: { role: 'player' } } }
    renderSchedule(lobsterEvent)

    expect(screen.queryByTestId('v2-matchmaking')).toBeNull()
    expect(legacyGenerateButton()).toBeNull()
    expect(screen.getByText(/no schedule generated yet/i)).toBeTruthy()
  })

  it('labels the format in prose, not the raw column value', () => {
    renderSchedule(lobsterEvent)

    expect(screen.getByText('Americano - Lobster Matching')).toBeTruthy()
    expect(screen.queryByText('lobster_matching')).toBeNull()
  })

  // Regression: gating V2 on format === 'lobster_matching' meant any event
  // carrying init.sql's old 'americano' default (seed rows, pre-D-020 events)
  // silently generated on the legacy V1 engine. V2 now serves every format.
  it.each(['americano', 'roundrobin', 'knockout', ''])(
    'serves the V2 matchmaker for an event with format %o',
    (format) => {
      renderSchedule({ ...lobsterEvent, format })

      expect(screen.getByTestId('v2-matchmaking')).toBeTruthy()
      expect(legacyGenerateButton()).toBeNull()
    },
  )
})

describe('Schedule — scoring progress', () => {
  it('shows no progress card with no saved schedule', () => {
    renderSchedule(lobsterEvent)
    expect(screen.queryByText(/of \d+ scored/)).toBeNull()
  })

  it('counts scored vs total using isMatchScored, not a hand-rolled check', () => {
    savedMatches = [
      { id: 'm1', round: 1, court: '1', team1Ids: ['p0', 'p1'], team2Ids: ['p2', 'p3'] },
      {
        id: 'm2',
        round: 1,
        court: '2',
        team1Ids: ['p4', 'p5'],
        team2Ids: ['p6', 'p7'],
        completed: true,
        score1: 6,
        score2: 3,
      },
      // Flagged completed but missing a score — must still count as unscored.
      {
        id: 'm3',
        round: 2,
        court: '1',
        team1Ids: ['p0', 'p2'],
        team2Ids: ['p1', 'p3'],
        completed: true,
        score1: null,
        score2: null,
      },
    ]
    renderSchedule(lobsterEvent)

    expect(screen.getByText('1 of 3 scored')).toBeTruthy()
  })

  it('offers a jump to the next unscored match for an admin viewing the saved schedule', () => {
    savedMatches = [
      {
        id: 'm1',
        round: 1,
        court: '1',
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        completed: true,
        score1: 6,
        score2: 3,
      },
      { id: 'm2', round: 1, court: '2', team1Ids: ['p4', 'p5'], team2Ids: ['p6', 'p7'] },
    ]
    renderSchedule(lobsterEvent)

    expect(screen.getByText(/next unscored match/i)).toBeTruthy()
  })

  it('offers no jump once every saved match is scored', () => {
    savedMatches = [
      {
        id: 'm1',
        round: 1,
        court: '1',
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        completed: true,
        score1: 6,
        score2: 3,
      },
    ]
    renderSchedule(lobsterEvent)

    expect(screen.getByText('1 of 1 scored')).toBeTruthy()
    expect(screen.queryByText(/next unscored match/i)).toBeNull()
  })

  it('offers no jump to a non-admin (score entry is admin-only)', () => {
    mockSession = { user: { app_metadata: { role: 'player' } } }
    savedMatches = [
      { id: 'm1', round: 1, court: '1', team1Ids: ['p0', 'p1'], team2Ids: ['p2', 'p3'] },
    ]
    renderSchedule(lobsterEvent)

    expect(screen.getByText('0 of 1 scored')).toBeTruthy()
    expect(screen.queryByText(/next unscored match/i)).toBeNull()
  })
})

describe('Schedule — retired Glicko surfaces (D-028)', () => {
  // The legacy controls are no longer reachable for an admin at any format, so
  // this now pins the V2 path (the only generator) rather than the V1 one.
  it('offers no "use Lobster Score" toggle', () => {
    renderSchedule(lobsterEvent)

    expect(screen.queryByText(/lobster score/i)).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('shows team level averages on a saved schedule but no Glicko team line', () => {
    savedMatches = [
      {
        id: 'm1',
        round: 1,
        court: '1',
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        team1Level: 7,
        team2Level: 7.5,
        score1: null,
        score2: null,
      },
    ]
    renderSchedule(lobsterEvent)

    expect(screen.getByText('Avg 3.5')).toBeTruthy()
    expect(screen.getByText('Avg 3.8')).toBeTruthy()
    expect(screen.queryByText(/^Lobster \d/)).toBeNull()
  })
})

describe('Schedule — the Mexicano draw (EV16)', () => {
  const mexicano = { ...lobsterEvent, format: 'mexicano' }
  const tenPlayers = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i}`,
    name: `Player ${i}`,
    playtomicLevel: 3,
    isLeftHanded: false,
    gender: 'male',
  }))

  it('shows the draw in place of the matchmaker', () => {
    renderSchedule(mexicano)

    expect(screen.queryByTestId('v2-matchmaking')).toBeNull()
    expect(screen.getByText(/who's in for round 1/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Draw round 1' })).toBeTruthy()
  })

  it.each([
    ['registrations', () => (registrationsLoaded = false)],
    ['matches', () => (savedMatches = undefined)],
  ])('ticks everyone in once the %s load after the rounds (#255)', (_, holdBack) => {
    holdBack()
    const ui = () => (
      <Schedule tournament={mexicano as unknown as NormalisedTournament} onNavigate={vi.fn()} />
    )
    const { rerender } = render(ui(), { wrapper: createWrapper().Wrapper })
    expect(screen.queryByText(/who's in for round 1/i)).toBeNull()

    registrationsLoaded = true
    savedMatches = []
    rerender(ui())
    expect(screen.getByText(/8 in · 2 courts/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Draw round 1' })).toHaveProperty('disabled', false)
  })

  it('says so when the registrations fail to load, rather than spinning', () => {
    registrationsLoaded = false
    registrationsFailed = true
    renderSchedule(mexicano)

    expect(screen.getByText('Could not load the draw. Refresh and try again.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /draw round/i })).toBeNull()
  })

  it('says when the draw opens, before the lock', () => {
    const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
    renderSchedule({ ...mexicano, date, time: '19:00' })

    expect(screen.getByText(/the draw opens when registration closes/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /draw round/i })).toBeNull()
  })

  it('previews the draw, then saves only the new round', () => {
    renderSchedule(mexicano)
    fireEvent.click(screen.getByRole('button', { name: 'Draw round 1' }))

    expect(screen.getByText(/preview — not saved yet/i)).toBeTruthy()
    expect(screen.queryByText('Reshuffle')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(mockSaveRound).toHaveBeenCalledTimes(1)
    const [{ tournamentId, draw }] = mockSaveRound.mock.calls[0]
    expect(tournamentId).toBe('t1')
    expect(draw.round).toBe(1)
    expect(draw.courts).toHaveLength(2)
    expect(draw.inPlayerIds).toHaveLength(8)
  })

  it('leaves out a player who is unticked', () => {
    renderSchedule(mexicano)
    fireEvent.click(screen.getByRole('button', { name: 'Player 0' }))
    expect(screen.getByText(/7 in · 1 court · 3 sit out/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Draw round 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mockSaveRound.mock.calls[0][0].draw.inPlayerIds).not.toContain('p0')
  })

  it('waits for the last round to be scored', () => {
    savedMatches = [
      { id: 'm1', round: 1, court: '1', team1Ids: ['p0', 'p1'], team2Ids: ['p2', 'p3'] },
    ]
    renderSchedule(mexicano)

    expect(screen.getByRole('button', { name: 'Draw round 2' })).toHaveProperty('disabled', true)
    expect(screen.getByText('Score every match of round 1 first.')).toBeTruthy()
  })

  it('swaps a sitter into a court before saving', () => {
    players.push(...tenPlayers.slice(8))
    try {
      renderSchedule(mexicano)
      fireEvent.click(screen.getByRole('button', { name: 'Draw round 1' }))
      fireEvent.click(screen.getByText('↔️ Swap players'))

      // Short names read "Player 3." here: the digit is the id's.
      const idOf = (el: HTMLElement) => `p${el.textContent?.match(/\d/)?.[0]}`
      const sittingWell = screen.getByText('Sitting out this round').parentElement!
      const sitter = within(sittingWell).getAllByText(/^Player \d\.$/)[0]
      const courtPlayer = screen
        .getAllByText(/^Player \d\.$/)
        .find((el) => !sittingWell.contains(el))!
      const [sitterId, courtId] = [idOf(sitter), idOf(courtPlayer)]
      fireEvent.click(sitter)
      fireEvent.click(courtPlayer)
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))

      const { draw } = mockSaveRound.mock.calls[0][0]
      const onCourt = draw.courts.flatMap((c: { team1: string[]; team2: string[] }) => [
        ...c.team1,
        ...c.team2,
      ])
      expect(onCourt).toContain(sitterId)
      expect(draw.sitters).toContain(courtId)
      expect(draw.sitters).not.toContain(sitterId)
    } finally {
      players.splice(8)
    }
  })

  it('waits for the learned ratings before drawing (G7)', () => {
    mockUseMmRatings.mockReturnValue({ data: undefined, isError: false })
    renderSchedule(mexicano)

    expect(screen.getByRole('button', { name: 'Draw round 1' })).toHaveProperty('disabled', true)
    expect(screen.getByText('Loading levels…')).toBeTruthy()
  })

  it('says so when the learned ratings fail to load (G7)', () => {
    mockUseMmRatings.mockReturnValue({ data: undefined, isError: true })
    renderSchedule(mexicano)

    expect(screen.getByText('Could not load the draw. Refresh and try again.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /draw round/i })).toBeNull()
  })

  it('raises no false error after a swap when someone registered is ticked out (G4)', () => {
    renderSchedule(mexicano)
    fireEvent.click(screen.getByRole('button', { name: 'Player 0' }))
    fireEvent.click(screen.getByRole('button', { name: 'Draw round 1' }))
    fireEvent.click(screen.getByText('↔️ Swap players'))
    const [first, second] = screen.getAllByText(/^Player \d\.$/)
    fireEvent.click(first)
    fireEvent.click(second)

    expect(screen.queryByText(/not scheduled this round/)).toBeNull()
    expect(screen.queryByText(/Non-registered/)).toBeNull()
  })

  it('says round 1 marks who is left out as a no-show (EV-D24)', () => {
    renderSchedule(mexicano)
    expect(screen.queryByText(/no-show/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Player 0' }))
    expect(screen.getByText('Saving marks the 1 left out as no-show.')).toBeTruthy()
  })

  it('keeps the draw when a reload of loaded ratings fails', () => {
    mockUseMmRatings.mockReturnValue({ data: {}, isError: true })
    renderSchedule(mexicano)

    expect(screen.getByRole('button', { name: 'Draw round 1' })).toHaveProperty('disabled', false)
  })
})
