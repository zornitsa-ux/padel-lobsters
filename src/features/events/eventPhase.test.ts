import { describe, it, expect } from 'vitest'
import {
  eventPhase,
  allMatchesScored,
  holdsResult,
  isMatchScored,
  isPhaseAtLeast,
  visibleEventTabs,
  anyResultsRevealed,
  isOscarsTabVisible,
  defaultEventTab,
  isRunOfShowVisible,
  isEventFinished,
  isEventUpcoming,
  eventTimeGroup,
  groupEventsByTime,
  raffleWinnersWithheld,
  EVENT_PHASES,
} from './eventPhase'
import type { EventPhase, EventTab, PhaseMatch } from './eventPhase'
import type { OscarsPhase } from '../oscars/oscarsPhase'
import scoredCases from '../../../supabase/tests/match_scored_cases.json'

// Fixed clock so `set` vs `live` never depends on the day the suite runs.
const NOW = new Date(2026, 6, 29) // 2026-07-29, local
const YESTERDAY = '2026-07-28'
const TODAY = '2026-07-29'
const TOMORROW = '2026-07-30'
const SHARED = '2026-07-29T21:00:00Z'

const scored = (score1 = 6, score2 = 3): PhaseMatch => ({ completed: true, score1, score2 })
const unscored = (): PhaseMatch => ({ completed: false, score1: null, score2: null })

type ScoredCase = {
  name: string
  completed: boolean | null
  score1: number | null
  score2: number | null
  scored: boolean
  holdsResult: boolean
}

// The same cases supabase/tests/match_scored.sh runs through private.match_scored.
describe('isMatchScored and holdsResult: shared cases (C-8)', () => {
  it.each(scoredCases.cases as ScoredCase[])(
    '$name',
    ({ scored, holdsResult: holds, ...match }) => {
      expect(isMatchScored(match)).toBe(scored)
      expect(holdsResult(match)).toBe(holds)
    },
  )
})

// The JSON can only say null; a row read from the client may leave keys out.
describe('isMatchScored and holdsResult: missing fields count as null', () => {
  it.each([
    [{}, false, false],
    [{ completed: true }, false, true],
    [{ score2: 0 }, false, true],
    [{ completed: true, score1: 6 }, false, true],
  ])('%o', (match, scored, holds) => {
    expect(isMatchScored(match)).toBe(scored)
    expect(holdsResult(match)).toBe(holds)
  })
})

describe('allMatchesScored', () => {
  it('is false for an empty schedule — there is nothing to seal', () => {
    expect(allMatchesScored([])).toBe(false)
  })

  it('is false when any match is unscored', () => {
    expect(allMatchesScored([scored(), scored(), unscored()])).toBe(false)
  })

  it('is false when a match is flagged complete but has no scores', () => {
    expect(allMatchesScored([scored(), { completed: true, score1: null, score2: null }])).toBe(
      false,
    )
  })

  it('is true when every match is completed with both scores', () => {
    expect(allMatchesScored([scored(), scored(0, 0), scored(6, 6)])).toBe(true)
  })
})

describe('eventPhase', () => {
  type Row = {
    label: string
    status: string
    date: string | null
    resultsSharedAt: string | null
    matches: PhaseMatch[]
    expected: EventPhase
  }

  const table: Row[] = [
    // ── open: no schedule saved, whatever else is true ──────────────────────
    {
      label: 'upcoming, no matches, future date',
      status: 'upcoming',
      date: TOMORROW,
      resultsSharedAt: null,
      matches: [],
      expected: 'open',
    },
    {
      label: 'upcoming, no matches, date already today',
      status: 'upcoming',
      date: TODAY,
      resultsSharedAt: null,
      matches: [],
      expected: 'open',
    },
    {
      label: 'no matches and no date at all',
      status: 'upcoming',
      date: null,
      resultsSharedAt: null,
      matches: [],
      expected: 'open',
    },

    // ── set: schedule saved, event day not here ────────────────────────────
    {
      label: 'matches saved, nothing scored, date tomorrow',
      status: 'upcoming',
      date: TOMORROW,
      resultsSharedAt: null,
      matches: [unscored(), unscored()],
      expected: 'set',
    },
    {
      label: 'matches saved, partially scored, date tomorrow',
      status: 'upcoming',
      date: TOMORROW,
      resultsSharedAt: null,
      matches: [scored(), unscored()],
      expected: 'set',
    },
    {
      label: 'status active but date still in the future',
      status: 'active',
      date: TOMORROW,
      resultsSharedAt: null,
      matches: [unscored()],
      expected: 'set',
    },

    // ── live: event day reached (or past), scores outstanding ──────────────
    {
      label: 'matches saved, nothing scored, date is today',
      status: 'upcoming',
      date: TODAY,
      resultsSharedAt: null,
      matches: [unscored(), unscored()],
      expected: 'live',
    },
    {
      label: 'matches saved, some scored, date is today',
      status: 'active',
      date: TODAY,
      resultsSharedAt: null,
      matches: [scored(), scored(), unscored()],
      expected: 'live',
    },
    {
      label: 'no date recorded, matches saved, scores outstanding',
      status: 'active',
      date: null,
      resultsSharedAt: null,
      matches: [unscored()],
      expected: 'live',
    },
    {
      label: 'last match completed but its scores are missing',
      status: 'active',
      date: TODAY,
      resultsSharedAt: null,
      matches: [scored(), { completed: true, score1: null, score2: null }],
      expected: 'live',
    },

    // ── sealed: every score in, Finish not pressed ─────────────────────────
    {
      label: 'DEFECT GUARD — all scored but not completed is sealed, never revealed',
      status: 'active',
      date: TODAY,
      resultsSharedAt: null,
      matches: [scored(), scored(), scored()],
      expected: 'sealed',
    },
    {
      label: 'all scored ahead of the event date still seals — nothing left to play',
      status: 'upcoming',
      date: TOMORROW,
      resultsSharedAt: null,
      matches: [scored(), scored()],
      expected: 'sealed',
    },
    {
      label: 'all scored with a stray reveal timestamp but status not completed',
      status: 'active',
      date: TODAY,
      resultsSharedAt: SHARED,
      matches: [scored()],
      expected: 'sealed',
    },

    // ── social: completed, embargo still on ────────────────────────────────
    {
      label: 'DEFECT GUARD — completed but not shared is social, not revealed',
      status: 'completed',
      date: TODAY,
      resultsSharedAt: null,
      matches: [scored(), scored()],
      expected: 'social',
    },
    {
      label: 'completed with an incomplete match set still reads completed',
      status: 'completed',
      date: TODAY,
      resultsSharedAt: null,
      matches: [scored(), unscored()],
      expected: 'social',
    },
    {
      label: 'completed with no matches loaded yet',
      status: 'completed',
      date: YESTERDAY,
      resultsSharedAt: null,
      matches: [],
      expected: 'social',
    },

    // ── social by the clock: finished at its end, ratings or not (EV-D1) ───
    {
      label: 'EV-D1 — past its end with no matches is finished, not open',
      status: 'active',
      date: YESTERDAY,
      resultsSharedAt: null,
      matches: [],
      expected: 'social',
    },
    {
      label: 'EV-D1 — past its end with scores missing is finished, not live',
      status: 'active',
      date: YESTERDAY,
      resultsSharedAt: null,
      matches: [scored(), unscored()],
      expected: 'social',
    },
    {
      label: 'EV-D1 — no scores yet the morning after is finished, not live',
      status: 'active',
      date: YESTERDAY,
      resultsSharedAt: null,
      matches: [unscored()],
      expected: 'social',
    },
    {
      label: 'EV-D1 — all scored and past its end is finished, not sealed',
      status: 'active',
      date: YESTERDAY,
      resultsSharedAt: null,
      matches: [scored()],
      expected: 'social',
    },
    {
      label: 'EV-D1 — past its end and revealed before ratings were applied',
      status: 'active',
      date: YESTERDAY,
      resultsSharedAt: SHARED,
      matches: [scored()],
      expected: 'revealed',
    },

    // ── revealed: embargo lifted ───────────────────────────────────────────
    {
      label: 'completed and shared',
      status: 'completed',
      date: YESTERDAY,
      resultsSharedAt: SHARED,
      matches: [scored(), scored()],
      expected: 'revealed',
    },
    {
      label: 'completed and shared with matches not yet loaded',
      status: 'completed',
      date: YESTERDAY,
      resultsSharedAt: SHARED,
      matches: [],
      expected: 'revealed',
    },
  ]

  it.each(table)('$label → $expected', ({ status, date, resultsSharedAt, matches, expected }) => {
    expect(eventPhase({ tournament: { status, date, resultsSharedAt }, matches, now: NOW })).toBe(
      expected,
    )
  })

  it('covers every phase in the table above', () => {
    const reached = new Set(table.map((row) => row.expected))
    expect([...EVENT_PHASES].filter((p) => !reached.has(p))).toEqual([])
  })

  it('treats the event date as reached at midnight local, not UTC', () => {
    const lateNight = new Date(2026, 6, 29, 23, 30)
    const tournament = {
      status: 'active',
      date: TODAY,
      time: '23:00',
      duration: 60,
      resultsSharedAt: null,
    }
    expect(eventPhase({ tournament, matches: [unscored()], now: lateNight })).toBe('live')
  })

  it('keeps an overrunning night live past its end while scores are missing', () => {
    const tournament = {
      status: 'active',
      date: TODAY,
      time: '19:00',
      duration: 120,
      resultsSharedAt: null,
    }
    const late = new Date(2026, 6, 29, 21, 15)
    expect(eventPhase({ tournament, matches: [scored(), unscored()], now: late })).toBe('live')
    expect(eventPhase({ tournament, matches: [scored(), scored()], now: late })).toBe('social')
  })

  it('keeps an overrun live past midnight, for up to three hours after the end', () => {
    // 22:30 + 120 minutes ends at 00:30 the next day.
    const tournament = {
      status: 'active',
      date: TODAY,
      time: '22:30',
      duration: 120,
      resultsSharedAt: null,
    }
    const matches = [scored(), unscored()]
    expect(eventPhase({ tournament, matches, now: new Date(2026, 6, 30, 1, 0) })).toBe('live')
    expect(eventPhase({ tournament, matches, now: new Date(2026, 6, 30, 3, 30) })).toBe('social')
  })

  it('is unaffected by Oscars or raffle state — they are not inputs', () => {
    // Enforced by the type signature: there is nowhere to pass them.
    const tournament = { status: 'completed', date: TODAY, resultsSharedAt: null }
    expect(eventPhase({ tournament, matches: [scored()], now: NOW })).toBe('social')
  })
})

describe('eventPhase — King of the Court (D-006, D-026)', () => {
  // NOW is 2026-07-29 00:00 local; a 10:00 start with 120 minutes ends at 12:00.
  const kotc = ({
    date = TOMORROW,
    status = 'upcoming',
    shown = false,
  }: {
    date?: string
    status?: string
    shown?: boolean
  }) => ({
    format: 'king_of_court',
    status,
    date,
    time: '10:00',
    duration: 120,
    resultsSharedAt: null,
    startingCourtsPublishedAt: shown ? SHARED : null,
  })
  const at = (hour: number) => new Date(2026, 6, 29, hour)
  const phase = (
    tournament: ReturnType<typeof kotc>,
    { now = NOW, hasFinalStandings = false } = {},
  ) => eventPhase({ tournament, matches: [], hasFinalStandings, now })

  it('is open before the assignments are shown, set once they are', () => {
    expect(phase(kotc({}))).toBe('open')
    expect(phase(kotc({ shown: true }))).toBe('set')
  })

  it('is live on the event day until the scheduled end, shown or not', () => {
    expect(phase(kotc({ date: TODAY, shown: true }), { now: at(11) })).toBe('live')
    expect(phase(kotc({ date: TODAY }), { now: at(9) })).toBe('live')
  })

  it('is social once the scheduled end has passed, with nobody finishing it', () => {
    expect(phase(kotc({ date: TODAY, shown: true }), { now: at(12) })).toBe('social')
    expect(phase(kotc({ date: YESTERDAY, shown: true }))).toBe('social')
  })

  it('is revealed as soon as final standings are saved, during the event or after', () => {
    expect(phase(kotc({ date: TODAY }), { now: at(11), hasFinalStandings: true })).toBe('revealed')
    expect(phase(kotc({ date: YESTERDAY }), { hasFinalStandings: true })).toBe('revealed')
  })

  it('ignores standings before the event day', () => {
    expect(phase(kotc({ shown: true }), { hasFinalStandings: true })).toBe('set')
  })

  it('ignores a legacy completed status and reveal: standings decide', () => {
    const legacy = { ...kotc({ date: YESTERDAY, status: 'completed' }), resultsSharedAt: SHARED }
    expect(eventPhase({ tournament: legacy, matches: [], now: NOW })).toBe('social')
  })

  it('leaves Americano on the match cascade', () => {
    const tournament = { ...kotc({ shown: true }), format: 'lobster_matching' }
    expect(phase(tournament)).toBe('open')
  })
})

describe('isEventUpcoming', () => {
  const event = (over: Record<string, unknown> = {}) => ({
    status: 'upcoming',
    format: 'king_of_court',
    date: TODAY,
    time: '10:00',
    duration: 120,
    ...over,
  })

  it('is a scheduled event that is not over yet', () => {
    expect(isEventUpcoming({ tournament: event(), now: new Date(2026, 6, 29, 11) })).toBe(true)
    expect(isEventUpcoming({ tournament: event(), now: new Date(2026, 6, 29, 12) })).toBe(false)
    expect(isEventUpcoming({ tournament: event({ status: 'completed' }), now: NOW })).toBe(false)
  })
})

describe('isEventFinished', () => {
  const event = (over: Record<string, unknown> = {}) => ({
    status: 'upcoming',
    format: 'king_of_court',
    date: TODAY,
    time: '10:00',
    duration: 120,
    ...over,
  })

  it('ends King of the Court at start + duration', () => {
    expect(isEventFinished({ tournament: event(), now: new Date(2026, 6, 29, 11, 59) })).toBe(false)
    expect(isEventFinished({ tournament: event(), now: new Date(2026, 6, 29, 12, 0) })).toBe(true)
  })

  it('defaults to 90 minutes when no duration is stored', () => {
    const tournament = event({ duration: null })
    expect(isEventFinished({ tournament, now: new Date(2026, 6, 29, 11, 29) })).toBe(false)
    expect(isEventFinished({ tournament, now: new Date(2026, 6, 29, 11, 30) })).toBe(true)
  })

  it('ends Americano at its end too, ratings applied or not (EV-D1)', () => {
    const americano = event({ format: 'lobster_matching' })
    expect(isEventFinished({ tournament: americano, now: new Date(2026, 6, 29, 11, 59) })).toBe(
      false,
    )
    expect(isEventFinished({ tournament: americano, now: new Date(2026, 6, 29, 12, 0) })).toBe(true)
  })

  it('treats applied ratings as finished, even before the end', () => {
    const early = event({ format: 'lobster_matching', date: TOMORROW, status: 'completed' })
    expect(isEventFinished({ tournament: early, now: NOW })).toBe(true)
  })
})

describe('eventTimeGroup', () => {
  const event = (over: Record<string, unknown> = {}) => ({
    status: 'upcoming',
    format: 'lobster_matching',
    date: YESTERDAY,
    time: '10:00',
    duration: 120,
    ...over,
  })

  it('puts an over event straight into finished, with no waiting period', () => {
    const kotc = event({ format: 'king_of_court', date: TODAY, time: '08:00', duration: 60 })
    expect(eventTimeGroup({ tournament: kotc, now: new Date(2026, 6, 29, 9) })).toBe('finished')
    const americano = event({ status: 'completed', date: TODAY })
    expect(eventTimeGroup({ tournament: americano, now: NOW })).toBe('finished')
  })

  it('holds a finished Americano as awaiting results until its ratings are applied', () => {
    expect(eventTimeGroup({ tournament: event(), now: NOW })).toBe('awaitingResults')
  })

  it('moves an Americano to Past at its end, not at midnight (EV-D1)', () => {
    const tonight = event({ date: TODAY, time: '19:00', duration: 120 })
    expect(eventTimeGroup({ tournament: tonight, now: new Date(2026, 6, 29, 20, 59) })).toBe(
      'upcoming',
    )
    expect(eventTimeGroup({ tournament: tonight, now: new Date(2026, 6, 29, 21, 0) })).toBe(
      'awaitingResults',
    )
  })

  it('keeps King of the Court upcoming until its end, even past midnight', () => {
    const late = event({ format: 'king_of_court', date: YESTERDAY, time: '23:00', duration: 120 })
    expect(eventTimeGroup({ tournament: late, now: new Date(2026, 6, 29, 0, 30) })).toBe('upcoming')
    expect(eventTimeGroup({ tournament: late, now: new Date(2026, 6, 29, 1, 0) })).toBe('finished')
  })

  it('keeps an event on its day, before it is over, upcoming', () => {
    expect(eventTimeGroup({ tournament: event({ date: TODAY }), now: NOW })).toBe('upcoming')
    expect(eventTimeGroup({ tournament: event({ date: TOMORROW }), now: NOW })).toBe('upcoming')
  })
})

describe('groupEventsByTime', () => {
  it('puts every event in exactly one group, keeping the input order', () => {
    const base = { status: 'upcoming', format: 'lobster_matching', time: '10:00', duration: 120 }
    const tournaments = [
      { ...base, id: 'next', date: TOMORROW },
      { ...base, id: 'pending', date: YESTERDAY },
      { ...base, id: 'done', date: YESTERDAY, status: 'completed' },
      { ...base, id: 'today', date: TODAY },
    ]
    const groups = groupEventsByTime({ tournaments, now: NOW })
    expect(groups.upcoming.map((t) => t.id)).toEqual(['next', 'today'])
    expect(groups.awaitingResults.map((t) => t.id)).toEqual(['pending'])
    expect(groups.finished.map((t) => t.id)).toEqual(['done'])
  })
})

describe('isPhaseAtLeast', () => {
  it('is true at the floor and above it', () => {
    expect(isPhaseAtLeast('sealed', 'sealed')).toBe(true)
    expect(isPhaseAtLeast('revealed', 'sealed')).toBe(true)
    expect(isPhaseAtLeast('social', 'open')).toBe(true)
  })

  it('is false below the floor', () => {
    expect(isPhaseAtLeast('live', 'sealed')).toBe(false)
    expect(isPhaseAtLeast('open', 'set')).toBe(false)
  })
})

describe('isOscarsTabVisible', () => {
  const table: Array<[OscarsPhase, boolean, boolean]> = [
    ['loading', false, false],
    ['loading', true, false],
    ['not_created', false, false],
    ['not_created', true, true],
    ['pre_start', false, false],
    ['pre_start', true, true],
    ['active', false, true],
    ['active', true, true],
    ['ended', false, true],
    ['ended', true, true],
    ['shared', false, true],
    ['shared', true, true],
  ]

  it.each(table)('%s / admin=%s → %s', (oscarsPhase, isAdmin, expected) => {
    expect(isOscarsTabVisible({ oscarsPhase, isAdmin })).toBe(expected)
  })

  // Every other door to /oscars was removed with the old admin menu, and the
  // run-of-show link to it only appears at `sealed`. Hidden here, an admin could
  // not create the session until the last match was scored.
  it('DEFECT GUARD — admins can reach Oscars before a session exists', () => {
    expect(isOscarsTabVisible({ oscarsPhase: 'not_created', isAdmin: true })).toBe(true)
    expect(isOscarsTabVisible({ oscarsPhase: 'not_created', isAdmin: false })).toBe(false)
  })

  it('DEFECT GUARD — an active session stays visible to players after Finish', () => {
    // The lockout was the tab reading `tournaments.status`. It cannot: the only
    // input here is the Oscars session phase.
    expect(isOscarsTabVisible({ oscarsPhase: 'active', isAdmin: false })).toBe(true)
  })
})

describe('visibleEventTabs', () => {
  const player = (phase: EventPhase, oscarsPhase: OscarsPhase = 'not_created') =>
    visibleEventTabs({ phase, isAdmin: false, oscarsPhase })
  const admin = (phase: EventPhase, oscarsPhase: OscarsPhase = 'not_created') =>
    visibleEventTabs({ phase, isAdmin: true, oscarsPhase })

  const playerTable: Array<[EventPhase, EventTab[]]> = [
    ['open', ['info', 'me']],
    ['set', ['info', 'me', 'schedule']],
    ['live', ['info', 'me', 'schedule']],
    ['sealed', ['info', 'me', 'schedule']],
    ['social', ['info', 'me', 'schedule']],
    ['revealed', ['info', 'me', 'schedule', 'results']],
  ]

  it.each(playerTable)('player at %s sees %j', (phase, expected) => {
    expect(player(phase)).toEqual(expected)
  })

  // Oscars is present throughout: an admin's door to it is open from `open`,
  // since with no session yet the tab is where one gets created.
  const adminTable: Array<[EventPhase, EventTab[]]> = [
    ['open', ['info', 'me', 'schedule', 'oscars', 'manage']],
    ['set', ['info', 'me', 'schedule', 'oscars', 'manage']],
    ['live', ['info', 'me', 'schedule', 'oscars', 'manage']],
    ['sealed', ['info', 'me', 'schedule', 'oscars', 'manage']],
    ['social', ['info', 'me', 'schedule', 'oscars', 'manage']],
    ['revealed', ['info', 'me', 'schedule', 'results', 'oscars', 'manage']],
  ]

  it.each(adminTable)('admin at %s sees %j', (phase, expected) => {
    expect(admin(phase)).toEqual(expected)
  })

  it('DEFECT GUARD — no Results tab for a player before the reveal', () => {
    for (const phase of ['open', 'set', 'live', 'sealed', 'social'] as EventPhase[]) {
      expect(player(phase)).not.toContain('results')
    }
    expect(player('revealed')).toContain('results')
  })

  it('DEFECT GUARD — no Results tab for an admin before the reveal either', () => {
    for (const phase of ['open', 'set', 'live', 'sealed', 'social'] as EventPhase[]) {
      expect(admin(phase)).not.toContain('results')
    }
    expect(admin('revealed')).toContain('results')
  })

  it('gates Results identically for both roles at every phase', () => {
    for (const phase of EVENT_PHASES) {
      expect(admin(phase).includes('results')).toBe(player(phase).includes('results'))
    }
  })

  // Standings, Oscars winners and raffle winners are three independent reveals.
  // Any one of them landing opens the Results door; each sub-tab inside keeps
  // its own gate.
  it('opens Results when the Oscars winners are shared, with standings still embargoed', () => {
    expect(visibleEventTabs({ phase: 'social', isAdmin: false, oscarsPhase: 'shared' })).toContain(
      'results',
    )
  })

  it('opens Results when the raffle is published, with standings still embargoed', () => {
    expect(visibleEventTabs({ phase: 'social', isAdmin: false, rafflePublished: true })).toContain(
      'results',
    )
    expect(visibleEventTabs({ phase: 'social', isAdmin: true, rafflePublished: true })).toContain(
      'results',
    )
  })

  it('DEFECT GUARD — a published raffle is never stranded behind a closed Results tab', () => {
    for (const phase of EVENT_PHASES) {
      expect(visibleEventTabs({ phase, isAdmin: false, rafflePublished: true })).toContain(
        'results',
      )
    }
  })

  it('keeps Results shut while none of the three has been revealed', () => {
    for (const phase of ['open', 'set', 'live', 'sealed', 'social'] as EventPhase[]) {
      for (const oscarsPhase of ['not_created', 'pre_start', 'active', 'ended'] as OscarsPhase[]) {
        expect(
          visibleEventTabs({ phase, isAdmin: true, oscarsPhase, rafflePublished: false }),
        ).not.toContain('results')
      }
    }
  })

  it('never offers manage to a player at any phase', () => {
    for (const phase of EVENT_PHASES) {
      expect(player(phase)).not.toContain('manage')
    }
  })

  it('gives admins Schedule from open so they can build it', () => {
    expect(admin('open')).toContain('schedule')
    expect(player('open')).not.toContain('schedule')
  })

  it('adds Oscars for a player once voting opens, at any tournament phase', () => {
    expect(player('social', 'active')).toEqual(['info', 'me', 'schedule', 'oscars'])
    expect(player('revealed', 'shared')).toEqual(['info', 'me', 'schedule', 'results', 'oscars'])
    expect(player('sealed', 'active')).toContain('oscars')
  })

  it('keeps tabs in a stable declared order', () => {
    const tabs = admin('revealed', 'shared')
    const indices = tabs.map((t) =>
      ['info', 'me', 'schedule', 'results', 'oscars', 'manage'].indexOf(t),
    )
    expect(indices).toEqual([...indices].sort((a, b) => a - b))
  })
})

describe('anyResultsRevealed', () => {
  it('is false until one of the three reveals lands', () => {
    expect(anyResultsRevealed({ phase: 'social' })).toBe(false)
    expect(anyResultsRevealed({ phase: 'sealed', oscarsPhase: 'ended' })).toBe(false)
    expect(anyResultsRevealed({ phase: 'live', rafflePublished: false })).toBe(false)
  })

  it('is true on standings, Oscars or raffle, independently', () => {
    expect(anyResultsRevealed({ phase: 'revealed' })).toBe(true)
    expect(anyResultsRevealed({ phase: 'social', oscarsPhase: 'shared' })).toBe(true)
    expect(anyResultsRevealed({ phase: 'social', rafflePublished: true })).toBe(true)
  })
})

describe('defaultEventTab', () => {
  it('lands a signed-in player on /me while the event is live', () => {
    expect(defaultEventTab({ phase: 'live', isSignedIn: true })).toBe('me')
  })

  // Shared links are bare /events/:id, so this viewer is the one the share was
  // aimed at — sending them to /me shows a sign-in wall instead of the event.
  it('DEFECT GUARD — never sends a signed-out visitor to /me', () => {
    for (const phase of EVENT_PHASES) {
      expect(defaultEventTab({ phase, isSignedIn: false })).not.toBe('me')
    }
    expect(defaultEventTab({ phase: 'live', isSignedIn: false })).toBe('info')
  })

  it('lands on results once revealed, signed in or not', () => {
    expect(defaultEventTab({ phase: 'revealed', isSignedIn: true })).toBe('results')
    expect(defaultEventTab({ phase: 'revealed', isSignedIn: false })).toBe('results')
  })

  it('lands on info everywhere else', () => {
    for (const phase of ['open', 'set', 'sealed', 'social'] as EventPhase[]) {
      expect(defaultEventTab({ phase, isSignedIn: true })).toBe('info')
    }
  })
})

describe('raffleWinnersWithheld', () => {
  const drawn = { rafflePublishedAt: null }
  const published = { rafflePublishedAt: '2026-07-29T21:30:00Z' }

  it('withholds a drawn-but-unpublished raffle from players', () => {
    expect(raffleWinnersWithheld({ tournament: drawn, isAdmin: false })).toBe(true)
  })

  it('never withholds from admins', () => {
    expect(raffleWinnersWithheld({ tournament: drawn, isAdmin: true })).toBe(false)
    expect(raffleWinnersWithheld({ tournament: published, isAdmin: true })).toBe(false)
  })

  it('stops withholding once published', () => {
    expect(raffleWinnersWithheld({ tournament: published, isAdmin: false })).toBe(false)
  })

  it('is independent of the standings reveal', () => {
    // Publishing the raffle before revealing standings, and vice versa, are
    // both legitimate — neither gate reads the other.
    expect(raffleWinnersWithheld({ tournament: published, isAdmin: false })).toBe(false)
    expect(raffleWinnersWithheld({ tournament: drawn, isAdmin: false })).toBe(true)
  })
})

describe('isRunOfShowVisible', () => {
  it('appears for admins from sealed onward', () => {
    for (const phase of ['sealed', 'social', 'revealed'] as EventPhase[]) {
      expect(isRunOfShowVisible({ phase, isAdmin: true })).toBe(true)
    }
  })

  it('is hidden before there is a full set of scores', () => {
    for (const phase of ['open', 'set', 'live'] as EventPhase[]) {
      expect(isRunOfShowVisible({ phase, isAdmin: true })).toBe(false)
    }
  })

  it('is never shown to players', () => {
    for (const phase of EVENT_PHASES) {
      expect(isRunOfShowVisible({ phase, isAdmin: false })).toBe(false)
    }
  })

  it('appears on the King of the Court event day for its Oscars and raffle', () => {
    const format = 'king_of_court'
    expect(isRunOfShowVisible({ phase: 'set', isAdmin: true, format })).toBe(false)
    for (const phase of ['live', 'social', 'revealed'] as EventPhase[]) {
      expect(isRunOfShowVisible({ phase, isAdmin: true, format })).toBe(true)
    }
  })
})

describe('Mexicano (DESIGN §9)', () => {
  // 19:00 for 120 minutes: ends 21:00 on the day.
  const mexicano = ({ date = TODAY } = {}) => ({
    format: 'mexicano',
    status: 'active',
    date,
    time: '19:00',
    duration: 120,
    resultsSharedAt: null,
  })
  const at = (hour: number, minute = 0) => new Date(2026, 6, 29, hour, minute)
  const phase = (matches: PhaseMatch[], now: Date, tournament = mexicano()) =>
    eventPhase({ tournament, matches, now })

  it('is open until round 1 is drawn, and set when drawn before the day', () => {
    expect(phase([], at(18))).toBe('open')
    expect(phase([unscored()], at(8), mexicano({ date: TOMORROW }))).toBe('set')
  })

  it('stays live between rounds: every drawn match scored is never sealed', () => {
    expect(phase([unscored(), unscored()], at(19, 10))).toBe('live')
    expect(phase([scored(), scored()], at(19, 30))).toBe('live')
  })

  it('is revealed by the clock once finished, never social', () => {
    expect(phase([scored(), scored()], at(21))).toBe('revealed')
    expect(phase([], at(21))).toBe('revealed')
  })

  it('stays live past its end while the overrun rule holds, then is revealed', () => {
    expect(phase([scored(), unscored()], at(21, 15))).toBe('live')
    expect(phase([scored(), unscored()], at(23, 59))).toBe('live')
    expect(
      eventPhase({
        tournament: mexicano(),
        matches: [scored(), unscored()],
        now: new Date(2026, 6, 30, 0, 30),
      }),
    ).toBe('revealed')
  })

  it('shows players Results from the first scored match', () => {
    const tabs = (anyScored: boolean) =>
      visibleEventTabs({ phase: 'live', isAdmin: false, format: 'mexicano', anyScored })
    expect(tabs(false)).not.toContain('results')
    expect(tabs(true)).toContain('results')
  })

  it("keeps an Americano's Results behind the reveal, scored or not", () => {
    const tabs = visibleEventTabs({ phase: 'live', isAdmin: false, format: null, anyScored: true })
    expect(tabs).not.toContain('results')
  })

  it('opens the run of show from live, so the Oscars and raffle run on the night', () => {
    const format = 'mexicano'
    expect(isRunOfShowVisible({ phase: 'set', isAdmin: true, format })).toBe(false)
    for (const phase of ['live', 'revealed'] as EventPhase[]) {
      expect(isRunOfShowVisible({ phase, isAdmin: true, format })).toBe(true)
    }
  })

  it('has no ratings to wait for, so goes straight to finished', () => {
    expect(eventTimeGroup({ tournament: mexicano({ date: YESTERDAY }), now: NOW })).toBe('finished')
  })
})

describe('Signup only (EV-D9)', () => {
  // NOW is 2026-07-29 00:00 local; a 10:00 start with 120 minutes ends at 12:00.
  const signupOnly = ({ date = TOMORROW, status = 'upcoming' } = {}) => ({
    format: 'signup_only',
    status,
    date,
    time: '10:00',
    duration: 120,
    resultsSharedAt: null,
  })
  const at = (hour: number) => new Date(2026, 6, 29, hour)
  const phase = (tournament: ReturnType<typeof signupOnly>, now = NOW) =>
    eventPhase({ tournament, matches: [], hasFinalStandings: true, now })

  it('is open before the day, live on it, and social once over; never revealed', () => {
    expect(phase(signupOnly())).toBe('open')
    expect(phase(signupOnly({ date: TODAY }), at(9))).toBe('live')
    expect(phase(signupOnly({ date: TODAY }), at(12))).toBe('social')
  })

  it('stays open after a switch from King of the Court with starting courts shown', () => {
    const switched = { ...signupOnly(), startingCourtsPublishedAt: SHARED }
    expect(eventPhase({ tournament: switched, matches: [], now: NOW })).toBe('open')
  })

  it('has no Schedule or Oscars tab, for admins too', () => {
    const tabs = visibleEventTabs({
      phase: 'live',
      isAdmin: true,
      oscarsPhase: 'active',
      format: 'signup_only',
    })
    expect(tabs).toEqual(['info', 'me', 'manage'])
  })

  it('opens Results only for published raffle winners', () => {
    const tabs = (rafflePublished: boolean) =>
      visibleEventTabs({ phase: 'social', isAdmin: false, rafflePublished, format: 'signup_only' })
    expect(tabs(false)).toEqual(['info', 'me'])
    expect(tabs(true)).toEqual(['info', 'me', 'results'])
  })

  it('shows the run of show from the event day, for the raffle', () => {
    const format = 'signup_only'
    expect(isRunOfShowVisible({ phase: 'open', isAdmin: true, format })).toBe(false)
    expect(isRunOfShowVisible({ phase: 'live', isAdmin: true, format })).toBe(true)
  })

  it('goes straight to Past once over, with nothing to apply', () => {
    expect(eventTimeGroup({ tournament: signupOnly({ date: YESTERDAY }), now: NOW })).toBe(
      'finished',
    )
  })
})
