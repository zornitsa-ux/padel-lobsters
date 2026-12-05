// What the draw screen needs for the next round (DESIGN §9, C-12): its number,
// who's in by default, who can be ticked, and the sit-outs so far. Pure.

import { isMatchScored } from '../eventPhase'
import type { MexicanoDraw } from './drawRound'

type Match = {
  round?: number | null
  court?: string | null
  team1Ids?: readonly (string | number)[] | null
  team2Ids?: readonly (string | number)[] | null
  score1?: number | null
  score2?: number | null
  completed?: boolean | null
}

type Registration = {
  playerId: string | number
  status?: string | null
  noShowAt?: string | null
}

export type NextDraw = {
  round: number
  defaultIn: string[]
  // Everyone who can be ticked: registered or in the event's matches.
  candidates: string[]
  sitCounts: Record<string, number>
  satLastRound: string[]
  // Round N-1 has a match not scored yet, so round N can't be drawn.
  lastRoundUnscored: boolean
}

const roundOf = (m: Match) => m.round ?? 1
const playersOf = (m: Match) => [...(m.team1Ids ?? []), ...(m.team2Ids ?? [])].map(String)

export function nextDraw({
  runs,
  matches,
  registrations,
}: {
  runs: readonly MexicanoDraw[]
  matches: readonly Match[]
  registrations: readonly Registration[]
}): NextDraw {
  const lastRound = Math.max(0, ...matches.map(roundOf))
  const registered = registrations.filter((r) => r.status === 'registered')
  const lastRun = runs.find((r) => r.round === lastRound) ?? null

  const defaultIn = lastRun
    ? withReplacements({ run: lastRun, matches })
    : lastRound === 0
      ? registered.filter((r) => r.noShowAt == null).map((r) => String(r.playerId))
      : [...new Set(matches.flatMap(playersOf))]

  const sat = runs.map((run) => satOut({ run, matches }))
  const sitCounts: Record<string, number> = {}
  sat.flat().forEach((id) => (sitCounts[id] = (sitCounts[id] ?? 0) + 1))

  return {
    round: lastRound + 1,
    defaultIn,
    candidates: [
      ...new Set([
        ...defaultIn,
        ...registered.map((r) => String(r.playerId)),
        ...matches.flatMap(playersOf),
      ]),
    ],
    sitCounts,
    satLastRound: lastRun ? satOut({ run: lastRun, matches }) : [],
    lastRoundUnscored: matches.some((m) => roundOf(m) === lastRound && !isMatchScored(m)),
  }
}

// The run's sitters, less anyone who played that round after all: a sitter
// brought in by Replace.
function satOut({ run, matches }: { run: MexicanoDraw; matches: readonly Match[] }) {
  const played = new Set(matches.filter((m) => roundOf(m) === run.round).flatMap(playersOf))
  return run.sitters.filter((id) => !played.has(id))
}

// The last run's list, with anyone Replace took out of that round swapped for
// whoever took their place. Replace swaps a player in place, slot for slot.
function withReplacements({ run, matches }: { run: MexicanoDraw; matches: readonly Match[] }) {
  const swapped = new Map<string, string>()
  run.courts.forEach((court) => {
    const match = matches.find((m) => roundOf(m) === run.round && m.court === court.court)
    if (!match) return
    const drawn = [...court.team1, ...court.team2]
    playersOf(match).forEach((now, i) => {
      if (drawn[i] && drawn[i] !== now) swapped.set(drawn[i], now)
    })
  })
  return run.inPlayerIds.map((id) => swapped.get(id) ?? id)
}
