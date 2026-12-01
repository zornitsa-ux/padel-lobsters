// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { levellingState, refreshLevelling, resetLevellingMock } from '../../test/levellingMock'
import { MemoryRouter } from 'react-router-dom'
import type { NormalisedTournament } from '../../lib/normalise'

/* ════════════════════════════════════════════════════════════════════════════
   The Info tab is about the event and only the event.

   It used to render `ScoresAndRankingSection`, whose podium and standings
   appeared on `(allScored || isCompleted)` — so the final ranking leaked the
   instant the last score was typed, while the admin was still on court, and it
   never imported `resultsWithheld()`. The whole section is deleted rather than
   guarded; Results owns rankings. These assertions pin that it stays deleted at
   every phase.
   ════════════════════════════════════════════════════════════════════════════ */

const mockUseApp = vi.fn()

const mockRegisterPlayer = vi.fn()
let mockMatches: unknown[] = []
vi.mock('./useTournamentSync', () => ({ useTournamentSync: vi.fn() }))
vi.mock('./useMatches', () => ({ useMatches: () => ({ data: mockMatches }) }))
vi.mock('../levelling/useMyLevelling', () => import('../../test/levellingMock'))
vi.mock('../levelling/useAdminLevelCheck', () => import('../../test/adminLevelMock'))
vi.mock('./registration/useSaveLevels', () => import('../../test/adminLevelMock'))
vi.mock('../../context/useApp', () => ({ useApp: () => mockUseApp() }))
vi.mock('./useTournaments', () => ({
  useUpdateTournament: () => ({ mutateAsync: vi.fn() }),
  useAddTournament: () => ({ mutateAsync: vi.fn() }),
}))
vi.mock('./useTransfers', () => ({
  useTransfers: () => ({ data: transfers }),
  useTransferActions: () => ({}),
}))
vi.mock('../players/usePlayers', () => ({ usePlayers: () => ({ data: players }) }))
vi.mock('./useRegistrations', () => ({
  useRegistrations: () => ({ data: registrations }),
  useRegistrationActions: () => ({
    registerPlayer: mockRegisterPlayer,
    updateRegistration: vi.fn(),
    cancelRegistration: vi.fn().mockResolvedValue({ status: 'cancelled', promotedPlayerId: null }),
    promoteWaitlistRegistration: vi.fn(),
  }),
}))
vi.mock('./teams/useTeams', () => ({ useTeamEntries: () => ({ teams: [], entries: [] }) }))
vi.mock('../../lib/confirmBus', () => ({ useConfirm: () => vi.fn() }))
vi.mock('../../lib/toastBus', () => ({ useToast: () => ({ showToast: vi.fn() }) }))
vi.mock('../settings/useSettings', () => ({ useSettings: () => ({ data: { whatsappLink: '' } }) }))

const Registration = (await import('./Registration')).default

const players = Array.from({ length: 4 }, (_, i) => ({
  id: `p${i}`,
  name: `Player ${i}`,
  playtomicLevel: 3,
}))

const allRegistered = () =>
  players.map((p, i) => ({
    id: `r${i}`,
    playerId: p.id,
    tournamentId: 't1',
    status: 'registered',
    paymentStatus: 'paid',
    registeredAt: { seconds: i },
  }))

// Reassigned per test; the mock factory reads it lazily.
let registrations: unknown[] = allRegistered()
let transfers: unknown[] = []

const baseTournament = {
  id: 't1',
  name: 'Friday Padel',
  date: '2026-07-29',
  time: '19:00',
  location: 'Padel Inc',
  status: 'active',
  format: 'lobster_matching',
  notes: 'Bring water',
  maxPlayers: 8,
  duration: 90,
  courts: [],
  totalPrice: 0,
  tikkieLink: '',
  genderMode: 'mixed',
  completedAt: null,
  resultsSharedAt: null,
  rafflePublishedAt: null,
} as unknown as NormalisedTournament

function renderInfo({
  isAdmin = false,
  ...overrides
}: { isAdmin?: boolean } & Partial<NormalisedTournament> = {}) {
  mockUseApp.mockReturnValue({
    session: { user: { id: 'p0' } },
    role: isAdmin ? 'admin' : 'player',
    isAdmin,
  })
  render(
    <MemoryRouter>
      <Registration
        tournament={{ ...baseTournament, ...overrides } as NormalisedTournament}
        onNavigate={vi.fn()}
      />
    </MemoryRouter>,
  )
}

// Every phase the event can be in, including the two that caused the leak.
const PHASES: Array<[string, Partial<NormalisedTournament>]> = [
  ['open', { status: 'upcoming' }],
  ['live', { status: 'active' }],
  ['sealed (all scored, not completed)', { status: 'active' }],
  ['social (completed, not shared)', { status: 'completed', resultsSharedAt: null }],
  [
    'revealed (completed and shared)',
    { status: 'completed', resultsSharedAt: '2026-07-29T21:00:00Z' },
  ],
]

beforeEach(() => {
  vi.clearAllMocks()
  resetLevellingMock()
  registrations = allRegistered()
  transfers = []
  // The day before the event, before its lock (07:00 on the day, EV-D12):
  // the list is still open.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 6, 28, 12))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Info tab — no results leak at any phase', () => {
  it.each(PHASES)('renders no podium, standings or ranking at %s', (_label, overrides) => {
    for (const isAdmin of [false, true]) {
      renderInfo({ isAdmin, ...overrides })

      expect(screen.queryByText(/podium/i)).toBeNull()
      expect(screen.queryByText(/final ranking/i)).toBeNull()
      expect(screen.queryByText(/standings/i)).toBeNull()
      expect(screen.queryByText(/🥇/)).toBeNull()
      expect(screen.queryByText(/points/i)).toBeNull()
      cleanup()
    }
  })

  it('DEFECT GUARD — offers no completion control', () => {
    // The second Finish button lived here and skipped applyTournamentRatings.
    renderInfo({ isAdmin: true, status: 'active' })

    expect(screen.queryByRole('button', { name: /mark tournament as complete/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /finish tournament/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /apply ratings/i })).toBeNull()
  })

  it('DEFECT GUARD — offers no Lobster Games button', () => {
    // The player's only Oscars door used to be here, wrapped in `!isCompleted`,
    // so Finish closed it. Oscars is a phase-gated tab now.
    renderInfo({ status: 'completed' })

    expect(screen.queryByText(/lobster games/i)).toBeNull()
  })

  it('offers no reveal control — that belongs to the run-of-show', () => {
    renderInfo({ isAdmin: true, status: 'completed', resultsSharedAt: null })

    expect(screen.queryByRole('button', { name: /reveal results/i })).toBeNull()
  })
})

describe('Info tab — the event, and only the event', () => {
  it('shows date, time, location and format', () => {
    renderInfo()

    expect(screen.queryByText('19:00 · 90min')).not.toBeNull()
    expect(screen.queryByText('Padel Inc')).not.toBeNull()
    expect(screen.queryByText(/format:/i)).not.toBeNull()
  })

  it('shows no format line for a signup-only event (EV-D9)', () => {
    renderInfo({ format: 'signup_only' })

    expect(screen.queryByText(/format:/i)).toBeNull()
    expect(screen.queryByText('Padel Inc')).not.toBeNull()
  })

  it('reduces the roster to two numbers', () => {
    renderInfo()

    // "4 of 8 · 0 waiting" rather than the old four-up Registered/Waitlist/
    // Max/Spots-left bar.
    expect(screen.queryByText(/4 of 8/)).not.toBeNull()
    expect(screen.queryByText(/spots left/i)).toBeNull()
  })

  it('still lists the roster', () => {
    renderInfo()

    // Names render through Registration's own `displayName` shortener, so match
    // loosely rather than pinning its output.
    expect(screen.queryAllByText(/Player/).length).toBeGreaterThan(0)
  })

  it('keeps rendering after the tournament completes', () => {
    renderInfo({ status: 'completed' })

    expect(screen.queryByText('Padel Inc')).not.toBeNull()
  })

  it('puts the roster line and the lists away together once ratings are applied', () => {
    // An admin sees full names, so "Player 0" is a name in the list.
    renderInfo({ isAdmin: true })
    expect(screen.queryAllByText(/Player \d/).length).toBeGreaterThan(0)
    cleanup()

    renderInfo({ isAdmin: true, status: 'completed' })

    expect(screen.queryByText(/4 of 8/)).toBeNull()
    expect(screen.queryAllByText(/Player \d/)).toHaveLength(0)
  })
})

describe('Info tab — players sign themselves up here', () => {
  // p0 is the signed-in viewer in `renderInfo`.
  const withoutViewer = () => allRegistered().filter((r) => r.playerId !== 'p0')

  it('offers registration to a signed-in player who has not joined', () => {
    registrations = withoutViewer()

    renderInfo()

    expect(screen.getByRole('button', { name: /register for this event/i })).not.toBeNull()
  })

  it('offers levelling instead of Register to a player who needs it', () => {
    registrations = withoutViewer()
    levellingState.needsLevelling = true

    renderInfo()

    expect(screen.getByTestId('levelling-card')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /register for this event/i })).toBeNull()
  })

  // A page loaded before levelling was required still shows Register; the gate answers.
  it('re-reads the gate when the server answers needs_level, and says why', async () => {
    registrations = withoutViewer()
    mockRegisterPlayer.mockResolvedValue({ regId: null, status: 'needs_level' })

    renderInfo()
    fireEvent.click(screen.getByRole('button', { name: /register for this event/i }))

    await waitFor(() => expect(refreshLevelling).toHaveBeenCalledOnce())
    expect(screen.getByRole('alert').textContent).toMatch(/set your level first/i)
  })

  it('offers the waitlist once the roster is full', () => {
    registrations = withoutViewer()

    renderInfo({ maxPlayers: 3 })

    expect(screen.getByRole('button', { name: /join the waitlist/i })).not.toBeNull()
  })

  it('confirms rather than re-offers when the viewer is already registered', () => {
    renderInfo()

    expect(screen.getByText(/you're registered/i)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /register for this event/i })).toBeNull()
  })

  it('offers no self-registration once the event is over', () => {
    registrations = withoutViewer()

    renderInfo({ status: 'completed' })

    expect(screen.queryByRole('button', { name: /register for this event/i })).toBeNull()
  })

  it('leaves admins the add-player flow, not a self-registration button', () => {
    registrations = withoutViewer()

    renderInfo({ isAdmin: true })

    expect(screen.queryByRole('button', { name: /register for this event/i })).toBeNull()
  })
})

describe('Info tab — the lock (EV-D12)', () => {
  const withoutViewer = () => allRegistered().filter((r) => r.playerId !== 'p0')
  // 07:00 on the event day, 12 hours before its 19:00 start.
  const atTheLock = () => vi.setSystemTime(new Date(2026, 6, 29, 7))

  it('says when registration closes', () => {
    renderInfo()

    expect(screen.getByText('Registration closes Wed 29 Jul, 07:00')).not.toBeNull()
  })

  it('closes signups and the waitlist at the lock', () => {
    registrations = withoutViewer()
    atTheLock()

    renderInfo({ maxPlayers: 3 })

    expect(screen.getByText('Registration closed')).not.toBeNull()
    expect(screen.getByText(/registration closed 12 hours before the start/i)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /register for this event/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /join the waitlist/i })).toBeNull()
  })

  it('says why when the server refuses a signup at the lock', async () => {
    registrations = withoutViewer()
    mockRegisterPlayer.mockResolvedValue({ regId: null, status: 'registration_closed' })

    renderInfo()
    fireEvent.click(screen.getByRole('button', { name: /register for this event/i }))

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/registration closed 12 hours/i),
    )
  })

  it('keeps the list for admins, without add, cancel or transfer', () => {
    atTheLock()

    renderInfo({ isAdmin: true })

    expect(screen.getByText('Registered (4/8)')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /register a player/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /cancel registration/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /transfer spot/i })).toBeNull()
  })

  it('leaves a player no offer to answer or withdraw after the lock', () => {
    transfers = [
      { id: 'x1', tournamentId: 't1', fromPlayerId: 'p1', toPlayerId: 'p0', status: 'pending' },
      { id: 'x2', tournamentId: 't1', fromPlayerId: 'p0', toPlayerId: 'p3', status: 'pending' },
    ]
    atTheLock()

    renderInfo()

    expect(screen.getByText(/transfers are closed for this event/i)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /accept/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /cancel offer/i })).toBeNull()
  })

  it('keeps a pending offer on screen for admins after the lock, with no new transfer', () => {
    transfers = [
      { id: 'x1', tournamentId: 't1', fromPlayerId: 'p1', toPlayerId: 'p2', status: 'pending' },
    ]
    atTheLock()

    renderInfo({ isAdmin: true })

    expect(screen.getByText(/pending transfer/i)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /transfer spot/i })).toBeNull()
  })

  it('offers add, cancel and transfer to admins before the lock', () => {
    renderInfo({ isAdmin: true })

    expect(screen.getByRole('button', { name: /register a player/i })).not.toBeNull()
    expect(screen.getAllByRole('button', { name: /cancel registration/i })).toHaveLength(4)
    expect(screen.getAllByRole('button', { name: /transfer spot/i })).toHaveLength(4)
  })
})

describe('Info tab — Replace from the lock (EV14)', () => {
  const atTheLock = () => vi.setSystemTime(new Date(2026, 6, 29, 7))
  afterEach(() => {
    mockMatches = []
  })

  it('offers Replace only for a player still in an unscored match, and marks a no-show', () => {
    atTheLock()
    mockMatches = [
      {
        id: 'm1',
        round: 1,
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        completed: true,
        score1: 6,
        score2: 4,
      },
      {
        id: 'm2',
        round: 2,
        team1Ids: ['p0', 'p2'],
        team2Ids: ['p1', 'p3'],
        completed: false,
        score1: null,
        score2: null,
      },
    ]
    registrations = [
      ...allRegistered().map((r) =>
        r.playerId === 'p3' ? { ...r, noShowAt: '2026-07-29T17:30:00Z' } : r,
      ),
    ]

    renderInfo({ isAdmin: true })

    expect(screen.getAllByRole('button', { name: 'Replace' })).toHaveLength(4)
    expect(screen.getByText('No-show')).not.toBeNull()
  })

  it('offers no Replace before the lock, or with no unscored match', () => {
    mockMatches = [
      {
        id: 'm1',
        round: 1,
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        completed: false,
        score1: null,
        score2: null,
      },
    ]
    renderInfo({ isAdmin: true })
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull()
    cleanup()

    atTheLock()
    mockMatches = [
      {
        id: 'm1',
        round: 1,
        team1Ids: ['p0', 'p1'],
        team2Ids: ['p2', 'p3'],
        completed: true,
        score1: 6,
        score2: 4,
      },
    ]
    renderInfo({ isAdmin: true })
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull()
  })
})

describe('Info tab — calendar with the date, share once registered', () => {
  // Share shows only while sign-ups are open. The event header carries the general share.
  const open = { status: 'upcoming', date: '2099-07-29' }

  it('keeps the calendar in the date card, with no share there', () => {
    renderInfo(open)

    const metaCard = screen.getByText('Padel Inc').closest('.card')
    expect(metaCard?.contains(screen.getByTitle('Add to Google Calendar'))).toBe(true)
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
  })

  it('asks a registered player to share with friends', () => {
    renderInfo(open)

    const share = screen.getByRole('button', { name: 'Share with friends' })
    expect(
      screen
        .getByText(/you're registered/i)
        .closest('.card')
        ?.contains(share),
    ).toBe(true)
  })

  it('does not ask before the player has registered', () => {
    registrations = allRegistered().filter((r) => r.playerId !== 'p0')
    renderInfo(open)

    expect(screen.queryByRole('button', { name: 'Share with friends' })).toBeNull()
  })

  it('drops share once the event has started', () => {
    renderInfo({ ...open, status: 'active' })

    expect(screen.queryByRole('button', { name: 'Share with friends' })).toBeNull()
    expect(screen.getByTitle('Add to Google Calendar')).toBeTruthy()
  })
})
