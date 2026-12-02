/* ════════════════════════════════════════════════════════════════════════════
   Event phase — the shared vocabulary for "where is this tournament in its
   life?". Pure: no React, no Supabase, unit-testable in the node environment,
   modelled on ./resultsPhase.ts and ../oscars/oscarsPhase.ts.

   Every tab, button and guard on an event surface reads `eventPhase()` rather
   than re-deriving the answer from whichever single flag was nearest to hand —
   that re-derivation is the shared root cause of the IA defects (rankings keyed
   off `allScored`, the Oscars door keyed off `status === 'completed'`, the tab
   strip keyed off `isAdmin` alone).

   Deliberate boundary: the phase cascade reads ONLY the tournament and its
   matches. Oscars and raffle state are inputs to the *visibility* helpers
   below, never to the phase itself — coupling the Oscars session lifecycle to
   tournament status through the UI is what locked players out of voting, and
   D-029 requires the results reveal to stay independent of everything else.
   ════════════════════════════════════════════════════════════════════════════ */

import { isEventDayReached, localDateString } from '../../lib/tournamentDate'
import {
  drawsEachRound,
  hasSchedule,
  ratingsOn,
  recordsMatches,
  runsOscars,
  savesPlacings,
  showsStandingsLive,
} from './presets'
import { isMatchScored } from '../../lib/matchScored'
import { eventEndMs, isEventFinished, ratingsApplied, type OverTournament } from './eventFinished'
import type { OscarsPhase } from '../oscars/oscarsPhase'

/**
 *   open     → no schedule yet; registration is the whole story
 *   set      → schedule saved (King of the Court: starting courts shown), event
 *              day not here yet
 *   live     → event under way, matches still unscored
 *   sealed   → every match scored, tournament not completed
 *   social   → completed, final ranking still withheld from players
 *   revealed → `resultsSharedAt` set; standings and winners are public
 *
 * Every event is finished at its scheduled end (event-system EV-D1), so a
 * finished Americano is `social` until revealed, scored or not.
 *
 * King of the Court has no matches, no ratings and no Reveal (D-026): it is
 * `live` on the event day, `social` once finished, and `revealed` as soon as
 * final standings are saved. Signup only (EV-D9) runs the same way, with no
 * starting courts or standings: `open`, `live` on the day, `social` once over.
 *
 * A Mexicano draws each round once the last is scored, so it is never `sealed`;
 * its standings are live, so never `social` either: `revealed` once finished
 * (DESIGN §9).
 */
export type EventPhase = 'open' | 'set' | 'live' | 'sealed' | 'social' | 'revealed'

export const EVENT_PHASES: readonly EventPhase[] = [
  'open',
  'set',
  'live',
  'sealed',
  'social',
  'revealed',
]

/** True when `phase` has reached `floor` or gone past it. */
export function isPhaseAtLeast(phase: EventPhase, floor: EventPhase): boolean {
  return EVENT_PHASES.indexOf(phase) >= EVENT_PHASES.indexOf(floor)
}

/** Only the match fields the phase cascade branches on. */
export type PhaseMatch = {
  completed?: boolean | null
  score1?: number | null
  score2?: number | null
}

/** Only the tournament fields the phase cascade branches on. */
export type PhaseTournament = {
  status: string
  date?: string | null
  resultsSharedAt: string | null
  format?: string | null
  startingCourtsPublishedAt?: string | null
  time?: string | null
  duration?: number | null
}

export { holdsResult, isMatchScored } from '../../lib/matchScored'

/** Empty is not "all scored" — an event with no schedule has nothing to seal. */
export function allMatchesScored(matches: readonly PhaseMatch[]): boolean {
  return matches.length > 0 && matches.every(isMatchScored)
}

/** How far scoring has got: scored matches out of the schedule. */
export function scoringProgress({ matches }: { matches: readonly PhaseMatch[] }): {
  scored: number
  total: number
  all: boolean
} {
  const scored = matches.filter(isMatchScored).length
  return { scored, total: matches.length, all: allMatchesScored(matches) }
}

/**
 * Derive the phase. `now` is injectable for tests; production callers leave it
 * default so it reads the real clock.
 */
export function eventPhase({
  tournament,
  matches,
  hasFinalStandings = false,
  now = new Date(),
}: {
  tournament: PhaseTournament
  matches: readonly PhaseMatch[]
  /** King of the Court only: some active team has a final rank. */
  hasFinalStandings?: boolean
  now?: Date
}): EventPhase {
  if (!recordsMatches(tournament)) {
    return unrecordedPhase({ tournament, hasFinalStandings, now })
  }
  const drawnEachRound = drawsEachRound(tournament)
  if (isEventFinished({ tournament, now })) {
    if (tournament.resultsSharedAt) return 'revealed'
    if (isOverrunning({ tournament, matches, now })) return 'live'
    return drawnEachRound ? 'revealed' : 'social'
  }
  if (matches.length === 0) return 'open'
  if (!drawnEachRound && allMatchesScored(matches)) return 'sealed'
  if (tournament.date && tournament.date > localDateString(now)) return 'set'
  return 'live'
}

// Past its scheduled end but within the night (OVERRUN_MS), with matches still
// to score: still being played, so players keep landing on their matches.
// After that it's over, scored or not.
function isOverrunning({
  tournament,
  matches,
  now,
}: {
  tournament: PhaseTournament
  matches: readonly PhaseMatch[]
  now: Date
}): boolean {
  if (ratingsApplied(tournament) || matches.length === 0) return false
  const end = eventEndMs({ tournament })
  return end != null && now.getTime() < end + OVERRUN_MS && !allMatchesScored(matches)
}

function unrecordedPhase({
  tournament,
  hasFinalStandings,
  now,
}: {
  tournament: PhaseTournament
  hasFinalStandings: boolean
  now: Date
}): EventPhase {
  const dayReached = isEventDayReached({ date: tournament.date ?? '', now })
  if (dayReached && hasFinalStandings && savesPlacings(tournament)) return 'revealed'
  if (isEventFinished({ tournament, now })) return 'social'
  if (dayReached) return 'live'
  return hasSchedule(tournament) && tournament.startingCourtsPublishedAt ? 'set' : 'open'
}

export {
  eventEndMs,
  eventLockMs,
  isEventFinished,
  isEventLocked,
  isRosterHidden,
  type OverTournament,
} from './eventFinished'

const OVERRUN_MS = 3 * 60 * 60_000

/**
 * Where the Events page lists an event: upcoming until finished (event-system
 * EV-D1); then `awaitingResults` (a plain "Results pending" card under Past)
 * while a rated event still has its ratings to apply, and `finished` (a results
 * card, which withholds unrevealed standings itself) after that. King of the
 * Court has no ratings, so it goes straight to `finished`.
 */
export type EventTimeGroup = 'upcoming' | 'awaitingResults' | 'finished'

export function eventTimeGroup({
  tournament,
  now = new Date(),
}: {
  tournament: OverTournament
  now?: Date
}): EventTimeGroup {
  if (!isEventFinished({ tournament, now })) return 'upcoming'
  const ratingsToApply = ratingsOn(tournament) && !ratingsApplied(tournament)
  return ratingsToApply ? 'awaitingResults' : 'finished'
}

export function groupEventsByTime<T extends OverTournament>({
  tournaments,
  now = new Date(),
}: {
  tournaments: T[]
  now?: Date
}): Record<EventTimeGroup, T[]> {
  const tagged = tournaments.map((t) => ({ t, group: eventTimeGroup({ tournament: t, now }) }))
  const pick = (group: EventTimeGroup) => tagged.filter((x) => x.group === group).map((x) => x.t)
  return {
    upcoming: pick('upcoming'),
    awaitingResults: pick('awaitingResults'),
    finished: pick('finished'),
  }
}

/** Scheduled and not over yet: what Home and the admin tools call "next". */
export function isEventUpcoming({
  tournament,
  now = new Date(),
}: {
  tournament: OverTournament
  now?: Date
}): boolean {
  const scheduled = tournament.status === 'upcoming' || tournament.status === 'active'
  return scheduled && !isEventFinished({ tournament, now })
}

/* ── Tab visibility ─────────────────────────────────────────────────────────
   Phase-gated so a surface only appears once it can say something true. The
   Oscars tab is gated on the Oscars session phase alone, never on tournament
   status.
   ───────────────────────────────────────────────────────────────────────── */

export type EventTab = 'info' | 'me' | 'schedule' | 'results' | 'oscars' | 'manage'

export const EVENT_TAB_ORDER: readonly EventTab[] = [
  'info',
  'me',
  'schedule',
  'results',
  'oscars',
  'manage',
]

/**
 * Players see Oscars for the whole voting-through-results stretch. Admins also
 * see it before there is anything to see — `not_created` and `pre_start` both
 * render the setup screen (`AdminView`), and that is the only door to it: the
 * run-of-show step that links here appears at `sealed`, so hiding the tab until
 * a session exists made the session uncreatable until every match was scored.
 */
export function isOscarsTabVisible({
  oscarsPhase,
  isAdmin,
}: {
  oscarsPhase: OscarsPhase
  isAdmin: boolean
}): boolean {
  if (oscarsPhase === 'loading') return false
  if (oscarsPhase === 'not_created' || oscarsPhase === 'pre_start') return isAdmin
  return true
}

/**
 * The three results the admin reveals independently, each on its own beat:
 * standings (`results_shared_at` → phase `revealed`), Oscars winners (the
 * session's `shared_at`), and raffle winners (`raffle_published_at`). The
 * Results tab is the shared home for all three. Live standings (Mexicano)
 * need no reveal: they count from the first scored match.
 */
export function anyResultsRevealed({
  phase,
  oscarsPhase = 'not_created',
  rafflePublished = false,
  liveStandings = false,
}: {
  phase: EventPhase
  oscarsPhase?: OscarsPhase
  rafflePublished?: boolean
  /** The preset shows standings live and a match is scored. */
  liveStandings?: boolean
}): boolean {
  return phase === 'revealed' || oscarsPhase === 'shared' || rafflePublished || liveStandings
}

export function visibleEventTabs({
  phase,
  isAdmin,
  oscarsPhase = 'not_created',
  rafflePublished = false,
  format,
  anyScored = false,
}: {
  phase: EventPhase
  isAdmin: boolean
  oscarsPhase?: OscarsPhase
  rafflePublished?: boolean
  format?: string | null
  /** Some match of the event is scored. */
  anyScored?: boolean
}): EventTab[] {
  const tabs: EventTab[] = ['info', 'me']

  // Admins reach Schedule from `open` because that is where they build it.
  if (hasSchedule({ format }) && (isAdmin || isPhaseAtLeast(phase, 'set'))) tabs.push('schedule')

  // Results opens as soon as ANY of its three reveals has landed, for everyone
  // including admins — the door is one gate, and each sub-tab inside then keeps
  // its own. Gating the door on the standings reveal alone stranded published
  // raffle winners behind a tab nobody could open. Nothing revealed yet means no
  // tab; an admin can still open `/events/:id/results` directly to preview,
  // since the route itself is not phase-gated.
  const liveStandings = showsStandingsLive({ format }) && anyScored
  if (anyResultsRevealed({ phase, oscarsPhase, rafflePublished, liveStandings }))
    tabs.push('results')

  if (runsOscars({ format }) && isOscarsTabVisible({ oscarsPhase, isAdmin })) tabs.push('oscars')

  if (isAdmin) tabs.push('manage')

  return tabs
}

/**
 * Where `/events/:id` lands when no tab is named.
 *
 * `isSignedIn` is not a nicety: shared links are bare `/events/:id`
 * (`ShareEventButton`), so the recipient of a "register and see details"
 * message is exactly the viewer who has nothing on the You tab — sending them
 * there lands them on a sign-in wall instead of the event.
 */
export function defaultEventTab({
  phase,
  isSignedIn,
}: {
  phase: EventPhase
  isSignedIn: boolean
}): EventTab {
  if (phase === 'live') return isSignedIn ? 'me' : 'info'
  if (phase === 'revealed') return 'results'
  return 'info'
}

/**
 * Whether THIS viewer should have the raffle winners withheld. Mirrors
 * `resultsWithheld` — the draw and the announcement are deliberately separate
 * beats so the room hears it from the admin first, and the two reveals are
 * independent of each other in either direction.
 */
export function raffleWinnersWithheld({
  tournament,
  isAdmin,
}: {
  tournament: { rafflePublishedAt?: string | null }
  isAdmin: boolean
}): boolean {
  return !isAdmin && !tournament.rafflePublishedAt
}

/**
 * The run-of-show is the closing sequence — irrelevant before scores are in.
 * King of the Court has no scores, and a Mexicano is never `sealed`: their
 * Oscars and raffle run on the event day.
 */
export function isRunOfShowVisible({
  phase,
  isAdmin,
  format,
}: {
  phase: EventPhase
  isAdmin: boolean
  format?: string | null
}): boolean {
  const waitsForScores = recordsMatches({ format }) && !drawsEachRound({ format })
  return isAdmin && isPhaseAtLeast(phase, waitsForScores ? 'sealed' : 'live')
}
