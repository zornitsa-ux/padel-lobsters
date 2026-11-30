// The to-dos an event leaves once it's over, and whether it's wrapped up
// (event-system DESIGN §5). Pure. Which to-dos exist follows from the preset's
// parts; Oscars and the raffle stay in the run of show as optional steps.

import { allMatchesScored, type PhaseMatch } from './eventPhase'
import { eventEndMs, isEventFinished, type OverTournament } from './eventFinished'
import { ratingsOn, recordsMatches, revealsStandings, savesPlacings } from './presets'

export type EventTodoId = 'enter_scores' | 'apply_ratings' | 'reveal_standings' | 'save_placings'

export type EventTodo = { id: EventTodoId; required: boolean; done: boolean }

export type TodoTournament = OverTournament & { resultsSharedAt: string | null }

export function eventTodos({
  tournament,
  matches,
  hasFinalStandings = false,
}: {
  tournament: TodoTournament
  matches: readonly PhaseMatch[]
  /** Placings presets only: some active team has a final rank. */
  hasFinalStandings?: boolean
}): EventTodo[] {
  const todos: EventTodo[] = []
  // An empty schedule leaves scores to enter: an Americano used only for signup
  // never wraps up, as it never could be finished before. The signup-only
  // preset (event model step 2) is the fix for that use.
  if (recordsMatches(tournament)) {
    todos.push({ id: 'enter_scores', required: true, done: allMatchesScored(matches) })
  }
  if (ratingsOn(tournament)) {
    todos.push({ id: 'apply_ratings', required: true, done: tournament.status === 'completed' })
  }
  if (revealsStandings(tournament)) {
    todos.push({
      id: 'reveal_standings',
      required: true,
      done: Boolean(tournament.resultsSharedAt),
    })
  }
  if (savesPlacings(tournament)) {
    todos.push({ id: 'save_placings', required: false, done: hasFinalStandings })
  }
  return todos
}

/** Finished, and no required to-do left. Worked out, never pressed. */
export function isWrappedUp({
  tournament,
  matches,
  hasFinalStandings = false,
  now = new Date(),
}: {
  tournament: TodoTournament
  matches: readonly PhaseMatch[]
  hasFinalStandings?: boolean
  now?: Date
}): boolean {
  if (!isEventFinished({ tournament, now })) return false
  return eventTodos({ tournament, matches, hasFinalStandings })
    .filter((t) => t.required)
    .every((t) => t.done)
}

export type WrapUpTournament = TodoTournament & { id: string }
export type WrapUpMatch = PhaseMatch & { tournamentId: string }
export type EventToWrapUp<T extends WrapUpTournament> = { tournament: T; openTodos: EventTodo[] }

/**
 * Finished events not wrapped up, each with its open required to-dos in order,
 * newest first. King of the Court never shows: its only to-do is optional.
 */
export function eventsToWrapUp<T extends WrapUpTournament>({
  tournaments,
  matches,
  now = new Date(),
}: {
  tournaments: readonly T[]
  matches: readonly WrapUpMatch[]
  now?: Date
}): EventToWrapUp<T>[] {
  const byEvent = matchesByEvent({ matches })
  return tournaments
    .map((tournament) => ({ tournament, matches: byEvent.get(tournament.id) ?? [] }))
    .filter(
      ({ tournament, matches }) =>
        isEventFinished({ tournament, now }) && !isWrappedUp({ tournament, matches, now }),
    )
    .map(({ tournament, matches }) => ({
      tournament,
      openTodos: eventTodos({ tournament, matches }).filter((t) => t.required && !t.done),
    }))
    .sort(
      (a, b) => endOrZero({ tournament: b.tournament }) - endOrZero({ tournament: a.tournament }),
    )
}

function matchesByEvent({ matches }: { matches: readonly WrapUpMatch[] }) {
  const byEvent = new Map<string, WrapUpMatch[]>()
  for (const m of matches) {
    const own = byEvent.get(m.tournamentId)
    if (own) own.push(m)
    else byEvent.set(m.tournamentId, [m])
  }
  return byEvent
}

const endOrZero = ({ tournament }: { tournament: OverTournament }) =>
  eventEndMs({ tournament }) ?? 0
