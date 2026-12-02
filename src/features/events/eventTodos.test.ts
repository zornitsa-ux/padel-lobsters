import { describe, expect, it } from 'vitest'
import { eventTodos, eventsToWrapUp, isWrappedUp } from './eventTodos'

const scored = { completed: true, score1: 6, score2: 3 }
const unscored = { completed: false, score1: null, score2: null }
const SHARED = '2026-07-29T21:00:00Z'
// 2026-07-29 19:00 + 120 minutes ends at 21:00 local.
const AFTER = new Date(2026, 6, 29, 22)
const DURING = new Date(2026, 6, 29, 20)

const americano = (over: Record<string, unknown> = {}) => ({
  status: 'upcoming',
  format: 'lobster_matching',
  date: '2026-07-29',
  time: '19:00',
  duration: 120,
  resultsSharedAt: null,
  ...over,
})
const kotc = (over: Record<string, unknown> = {}) => americano({ format: 'king_of_court', ...over })

const ids = (todos: { id: string }[]) => todos.map((t) => t.id)

describe('eventTodos', () => {
  it('gives Americano scores, ratings and the reveal, all required', () => {
    const todos = eventTodos({ tournament: americano(), matches: [scored, unscored] })
    expect(ids(todos)).toEqual(['enter_scores', 'apply_ratings', 'reveal_standings'])
    expect(todos.every((t) => t.required && !t.done)).toBe(true)
  })

  it('marks each Americano to-do done from its own data', () => {
    const tournament = americano({ status: 'completed', resultsSharedAt: SHARED })
    const todos = eventTodos({ tournament, matches: [scored] })
    expect(todos.every((t) => t.done)).toBe(true)
  })

  it('counts an empty schedule as scores still to enter', () => {
    const [scores] = eventTodos({ tournament: americano(), matches: [] })
    expect(scores).toEqual({ id: 'enter_scores', required: true, done: false })
  })

  it('gives King of the Court only the optional placings', () => {
    expect(eventTodos({ tournament: kotc(), matches: [] })).toEqual([
      { id: 'save_placings', required: false, done: false },
    ])
    expect(eventTodos({ tournament: kotc(), matches: [], hasFinalStandings: true })).toEqual([
      { id: 'save_placings', required: false, done: true },
    ])
  })
})

describe('isWrappedUp', () => {
  const done = americano({ status: 'completed', resultsSharedAt: SHARED })

  it('wraps up an Americano once finished and every required to-do is done', () => {
    expect(isWrappedUp({ tournament: done, matches: [scored], now: AFTER })).toBe(true)
  })

  it('is not wrapped up while a required to-do is left', () => {
    const unrevealed = americano({ status: 'completed' })
    expect(isWrappedUp({ tournament: unrevealed, matches: [scored], now: AFTER })).toBe(false)
    expect(isWrappedUp({ tournament: americano(), matches: [scored], now: AFTER })).toBe(false)
  })

  it('never wraps up an Americano with no schedule', () => {
    expect(isWrappedUp({ tournament: done, matches: [], now: AFTER })).toBe(false)
  })

  it('wraps up King of the Court at its end, placings saved or not', () => {
    expect(isWrappedUp({ tournament: kotc(), matches: [], now: DURING })).toBe(false)
    expect(isWrappedUp({ tournament: kotc(), matches: [], now: AFTER })).toBe(true)
  })
})

describe('Signup only (EV-D9)', () => {
  const signupOnly = (over: Record<string, unknown> = {}) =>
    americano({ format: 'signup_only', ...over })

  it('leaves no to-dos', () => {
    expect(eventTodos({ tournament: signupOnly(), matches: [] })).toEqual([])
  })

  it('wraps up at its end, by the clock alone', () => {
    expect(isWrappedUp({ tournament: signupOnly(), matches: [], now: DURING })).toBe(false)
    expect(isWrappedUp({ tournament: signupOnly(), matches: [], now: AFTER })).toBe(true)
  })

  it('never reaches the not-wrapped-up list', () => {
    const tournaments = [{ id: 's', ...signupOnly() }]
    expect(eventsToWrapUp({ tournaments, matches: [], now: AFTER })).toEqual([])
  })
})

describe('Mexicano (DESIGN §9)', () => {
  const mexicano = (over: Record<string, unknown> = {}) =>
    americano({ format: 'mexicano', ...over })

  it('leaves only the scores to enter', () => {
    const todos = eventTodos({ tournament: mexicano(), matches: [scored, unscored] })
    expect(todos).toEqual([{ id: 'enter_scores', required: true, done: false }])
  })

  it('wraps up once finished with every drawn match scored', () => {
    expect(isWrappedUp({ tournament: mexicano(), matches: [scored], now: AFTER })).toBe(true)
    expect(isWrappedUp({ tournament: mexicano(), matches: [scored], now: DURING })).toBe(false)
    expect(isWrappedUp({ tournament: mexicano(), matches: [scored, unscored], now: AFTER })).toBe(
      false,
    )
  })
})

describe('eventsToWrapUp', () => {
  const event = (id: string, over: Record<string, unknown> = {}) => ({ id, ...americano(over) })
  const of = (tournamentId: string, match: typeof scored | typeof unscored) => ({
    tournamentId,
    ...match,
  })
  const wrapUp = (
    tournaments: ReturnType<typeof event>[],
    matches: ReturnType<typeof of>[] = [],
    now = AFTER,
  ) => eventsToWrapUp({ tournaments, matches, now })
  const open = (tournaments: ReturnType<typeof event>[], matches: ReturnType<typeof of>[] = []) =>
    wrapUp(tournaments, matches).map((e) => [e.tournament.id, ids(e.openTodos)])

  it('lists each required to-do while it is open, in order', () => {
    expect(open([event('a')], [of('a', unscored)])).toEqual([
      ['a', ['enter_scores', 'apply_ratings', 'reveal_standings']],
    ])
    expect(open([event('a')], [of('a', scored)])).toEqual([
      ['a', ['apply_ratings', 'reveal_standings']],
    ])
    expect(open([event('a', { status: 'completed' })], [of('a', scored)])).toEqual([
      ['a', ['reveal_standings']],
    ])
  })

  it('leaves out a wrapped up event', () => {
    const done = event('a', { status: 'completed', resultsSharedAt: SHARED })
    expect(wrapUp([done], [of('a', scored)])).toEqual([])
  })

  it('leaves out an event not finished yet', () => {
    expect(eventsToWrapUp({ tournaments: [event('a')], matches: [], now: DURING })).toEqual([])
  })

  it('never lists King of the Court, whose placings are optional', () => {
    expect(wrapUp([{ id: 'k', ...kotc() }])).toEqual([])
  })

  it('lists an Americano with no schedule, scores still to enter', () => {
    expect(open([event('a')])).toEqual([
      ['a', ['enter_scores', 'apply_ratings', 'reveal_standings']],
    ])
  })

  it('reads only its own matches', () => {
    expect(open([event('a'), event('b', { date: '2026-07-28' })], [of('a', scored)])).toEqual([
      ['a', ['apply_ratings', 'reveal_standings']],
      ['b', ['enter_scores', 'apply_ratings', 'reveal_standings']],
    ])
  })

  it('puts the newest event first', () => {
    const older = event('older', { date: '2026-07-01' })
    const newer = event('newer', { date: '2026-07-15' })
    expect(wrapUp([older, newer]).map((e) => e.tournament.id)).toEqual(['newer', 'older'])
  })
})
