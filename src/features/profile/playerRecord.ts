// A member's record (profile-revamp C-1 to C-4): derived on the client from
// events, registrations, matches and saved team placings (PF-D7). Pure.

import { eventParticipantIds } from '../events/eventParticipants'
import { isEventFinished, type OverTournament } from '../events/eventFinished'
import { eventStandings, placingIn, withPlayers } from '../events/eventStandings'
import {
  PRESETS,
  addsMatchPointsToStats,
  presetFor,
  recordsMatches,
  revealsStandings,
  savesPlacings,
  type EventPreset,
} from '../events/presets'
import { isSelectablePlayer } from '../players/playerSelectors'
import { isMatchScored } from '../../lib/matchScored'
import { scoreOf } from '../../lib/standings'
import { localDateString } from '../../lib/tournamentDate'
import type { TeamResultsByEvent } from '../events/kingOfCourt/kotcPlayer'
import type { PlayerStats } from '../../lib/playerStats'
import type { NormalisedRegistration } from '../../lib/normalise'
import type { LeagueEntry } from './leagueRecord'

// ── Inputs ───────────────────────────────────────────────────────────────────

export type RecordTournament = OverTournament & {
  id: string
  name: string
  date: string
  resultsSharedAt: string | null
}

export type RecordRegistration = Pick<
  NormalisedRegistration,
  'playerId' | 'tournamentId' | 'status' | 'noShowAt'
>

export type RecordMatch = {
  tournamentId: string
  team1Ids?: (string | number)[] | null
  team2Ids?: (string | number)[] | null
  score1?: string | number | null
  score2?: string | number | null
  completed?: boolean | null
}

export type RecordPlayer = { id: string | number; status?: string | null }

// ── C-1 ──────────────────────────────────────────────────────────────────────

export type WinLoss = { won: number; lost: number; draws: number }

export type EntryResult =
  | ({ kind: 'placed'; place: number; of: number } & WinLoss)
  | ({ kind: 'played' } & WinLoss) // 0–0–0 when no matches are recorded

export type PlayedWith = { playerId: string; as: 'partner' | 'opponent'; matches: number }

export type EventEntry = {
  source: 'event'
  eventId: string
  date: string
  name: string
  presetId: EventPreset['id']
  result: EntryResult
  // Points for and against; only where the preset adds match points to stats.
  games: { for: number; against: number } | null
  playedWith: PlayedWith[]
  // The other members who took part, for "You and them" (C-3).
  tookPartWith: string[]
}

export type RecordTotals = {
  events: number
  formats: number
  matches: WinLoss
  games: { for: number; against: number } | null
}

export type PlayerRecord = { events: EventEntry[]; totals: RecordTotals }

type MatchSide = { mine: string[]; theirs: string[]; myScore: number; theirScore: number }

const ids = (list: RecordMatch['team1Ids']) => (list ?? []).map(String)

const sideOf = ({
  match,
  playerId,
}: {
  match: RecordMatch
  playerId: string
}): MatchSide | null => {
  const t1 = ids(match.team1Ids)
  const t2 = ids(match.team2Ids)
  const onT1 = t1.includes(playerId)
  if (!onT1 && !t2.includes(playerId)) return null
  const s1 = scoreOf(match.score1)
  const s2 = scoreOf(match.score2)
  return {
    mine: onT1 ? t1 : t2,
    theirs: onT1 ? t2 : t1,
    myScore: onT1 ? s1 : s2,
    theirScore: onT1 ? s2 : s1,
  }
}

const winLossOf = ({ sides }: { sides: readonly MatchSide[] }): WinLoss => ({
  won: sides.filter((s) => s.myScore > s.theirScore).length,
  lost: sides.filter((s) => s.myScore < s.theirScore).length,
  draws: sides.filter((s) => s.myScore === s.theirScore).length,
})

const gamesOf = ({ sides }: { sides: readonly MatchSide[] }) => ({
  for: sides.reduce((sum, s) => sum + s.myScore, 0),
  against: sides.reduce((sum, s) => sum + s.theirScore, 0),
})

// `teamPartners`: a saved team's partners, who count with 0 matches when the
// format records none (King of the Court).
const playedWithOf = ({
  sides,
  teamPartners,
  playerId,
  isMember,
}: {
  sides: readonly MatchSide[]
  teamPartners: readonly string[]
  playerId: string
  isMember: (id: string) => boolean
}): PlayedWith[] => {
  const counts = new Map<string, PlayedWith>()
  const add = (id: string, as: PlayedWith['as'], matches: number) => {
    if (id === playerId || !isMember(id)) return
    const key = `${as}:${id}`
    const row = counts.get(key) ?? { playerId: id, as, matches: 0 }
    counts.set(key, { ...row, matches: row.matches + matches })
  }
  teamPartners.forEach((id) => add(id, 'partner', 0))
  sides.forEach((s) => {
    s.mine.forEach((id) => add(id, 'partner', 1))
    s.theirs.forEach((id) => add(id, 'opponent', 1))
  })
  return [...counts.values()].sort((a, b) => b.matches - a.matches)
}

// Results' rule: a revealing preset shows its place once shared, others at once.
const placeVisible = ({ tournament }: { tournament: RecordTournament }) =>
  !revealsStandings(tournament) || Boolean(tournament.resultsSharedAt)

const placeIn = ({
  tournament,
  matches,
  registrations,
  teamResults,
  players,
  playerId,
}: {
  tournament: RecordTournament
  matches: readonly RecordMatch[]
  registrations: readonly RecordRegistration[]
  teamResults: TeamResultsByEvent
  players: readonly RecordPlayer[]
  playerId: string
}): { place: number; of: number } | null => {
  if (!placeVisible({ tournament })) return null
  if (savesPlacings(tournament)) {
    const results = teamResults.get(tournament.id) ?? []
    const rank = results.find((r) => r.playerIds.includes(playerId))?.finalRank
    return rank == null ? null : { place: rank, of: results.length }
  }
  if (!recordsMatches(tournament)) return null
  const standings = eventStandings({
    tournamentId: tournament.id,
    format: tournament.format,
    matches: matches.map((m) => ({ ...m, team1Ids: ids(m.team1Ids), team2Ids: ids(m.team2Ids) })),
    registrations,
  })
  // The place Scores shows: rows of players no longer in the roster close up.
  const placing = placingIn({ standings: withPlayers({ standings, players }), playerId })
  return placing && { place: placing.rank, of: placing.total }
}

const groupBy = <T>({ items, key }: { items: readonly T[]; key: (item: T) => string }) => {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const list = map.get(key(item))
    if (list) list.push(item)
    else map.set(key(item), [item])
  }
  return map
}

const formatOf = Object.fromEntries(PRESETS.map((p) => [p.id, p.format])) as Record<
  EventPreset['id'],
  EventPreset['format']
>

export function recordTotals({ events }: { events: readonly EventEntry[] }): RecordTotals {
  const add = (a: WinLoss, b: WinLoss): WinLoss => ({
    won: a.won + b.won,
    lost: a.lost + b.lost,
    draws: a.draws + b.draws,
  })
  const withGames = events.flatMap((e) => (e.games ? [e.games] : []))
  return {
    events: events.length,
    formats: new Set(events.map((e) => e.presetId)).size,
    matches: events
      .filter((e) => recordsMatches({ format: formatOf[e.presetId] }))
      .reduce<WinLoss>((sum, e) => add(sum, e.result), { won: 0, lost: 0, draws: 0 }),
    games: withGames.length
      ? withGames.reduce((sum, g) => ({ for: sum.for + g.for, against: sum.against + g.against }))
      : null,
  }
}

/** Every finished event the player took part in, newest first, with totals (C-1). */
export function buildPlayerRecord({
  playerId,
  tournaments,
  registrations,
  matches,
  teamResults,
  players,
  now = new Date(),
}: {
  playerId: string
  tournaments: readonly RecordTournament[]
  registrations: readonly RecordRegistration[]
  matches: readonly RecordMatch[]
  teamResults: TeamResultsByEvent
  players: readonly RecordPlayer[]
  now?: Date
}): PlayerRecord {
  const playersById = new Map(players.map((p) => [String(p.id), p]))
  const isMember = (id: string) => {
    const player = playersById.get(id)
    return player != null && isSelectablePlayer(player)
  }
  const regsByEvent = groupBy({ items: registrations, key: (r) => String(r.tournamentId) })
  const matchesByEvent = groupBy({ items: matches, key: (m) => String(m.tournamentId) })

  const events = tournaments.flatMap((tournament): EventEntry[] => {
    if (!isEventFinished({ tournament, now })) return []
    const eventRegs = regsByEvent.get(tournament.id) ?? []
    const eventMatches = matchesByEvent.get(tournament.id) ?? []
    const tookPart = eventParticipantIds({
      registrations: eventRegs,
      matches: eventMatches,
      players,
    })
    if (!tookPart.includes(playerId)) return []

    const sides = recordsMatches(tournament)
      ? eventMatches.filter(isMatchScored).flatMap((match) => sideOf({ match, playerId }) ?? [])
      : []
    const winLoss = winLossOf({ sides })
    const place = placeIn({
      tournament,
      matches: eventMatches,
      registrations: eventRegs,
      teamResults,
      players,
      playerId,
    })
    return [
      {
        source: 'event',
        eventId: tournament.id,
        date: tournament.date,
        name: tournament.name,
        presetId: presetFor(tournament).id,
        result: place ? { kind: 'placed', ...place, ...winLoss } : { kind: 'played', ...winLoss },
        games: addsMatchPointsToStats(tournament) ? gamesOf({ sides }) : null,
        playedWith: playedWithOf({
          sides,
          teamPartners:
            teamResults.get(tournament.id)?.find((r) => r.playerIds.includes(playerId))
              ?.playerIds ?? [],
          playerId,
          isMember,
        }),
        tookPartWith: tookPart.filter((id) => id !== playerId && isMember(id)),
      },
    ]
  })

  const newestFirst = events.sort(
    (a, b) => b.date.localeCompare(a.date) || b.eventId.localeCompare(a.eventId),
  )
  return { events: newestFirst, totals: recordTotals({ events: newestFirst }) }
}

/** Finished events per member for the whole roster, in one pass (PF6's events count). */
export function eventCounts({
  tournaments,
  registrations,
  matches,
  players,
  now = new Date(),
}: {
  tournaments: readonly RecordTournament[]
  registrations: readonly RecordRegistration[]
  matches: readonly RecordMatch[]
  players: readonly RecordPlayer[]
  now?: Date
}): Map<string, number> {
  const regsByEvent = groupBy({ items: registrations, key: (r) => String(r.tournamentId) })
  const matchesByEvent = groupBy({ items: matches, key: (m) => String(m.tournamentId) })
  const counts = new Map<string, number>()
  for (const tournament of tournaments) {
    if (!isEventFinished({ tournament, now })) continue
    const ids = eventParticipantIds({
      registrations: regsByEvent.get(tournament.id) ?? [],
      matches: matchesByEvent.get(tournament.id) ?? [],
      players,
    })
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/** The record within one calendar year (PF-D10). */
export function seasonSummary({
  record,
  year,
}: {
  record: PlayerRecord
  year: number
}): PlayerRecord {
  const events = record.events.filter((e) => e.date.startsWith(`${year}-`))
  return { events, totals: recordTotals({ events }) }
}

/** The matches of finished events, for `buildPlayerStats` under `partnerRecords` (C-4). */
export function finishedEventMatches<M extends { tournamentId: string | number }>({
  tournaments,
  matches,
  now = new Date(),
}: {
  tournaments: readonly RecordTournament[]
  matches: readonly M[]
  now?: Date
}): M[] {
  const finished = new Set(
    tournaments.filter((tournament) => isEventFinished({ tournament, now })).map((t) => t.id),
  )
  return matches.filter((m) => finished.has(String(m.tournamentId)))
}

// ── C-2 ──────────────────────────────────────────────────────────────────────

export const PUBLIC_WINDOW_MONTHS = 3
export const PUBLIC_MIN_MATCHES = 10

export type PublicEntry = {
  eventId: string
  date: string
  name: string
  presetId: EventPreset['id']
  place: { place: number; of: number } | null // null: "played"
}

export type PublicRecord = {
  events: number
  matches: { won: number; lost: number; total: number } | null
  bestFinish: { place: number; of: number } | null
  recent: PublicEntry[]
}

// Local dates, as event dates are. 31 May goes back to 28 Feb, not 3 Mar.
const windowStart = ({ now }: { now: Date }) => {
  const month = now.getMonth() - PUBLIC_WINDOW_MONTHS
  const lastDay = new Date(now.getFullYear(), month + 1, 0).getDate()
  return localDateString(new Date(now.getFullYear(), month, Math.min(now.getDate(), lastDay)))
}

const placeOf = ({ result }: { result: EntryResult }) =>
  result.kind === 'placed' ? { place: result.place, of: result.of } : null

// Best place; on a tie of places, the bigger field.
const bestOf = ({ places }: { places: { place: number; of: number }[] }) =>
  [...places].sort((a, b) => a.place - b.place || b.of - a.of)[0] ?? null

/** What other members see (C-2, PF-D4): no win %, no W–L under 10 matches. */
export function publicRecord({
  record,
  now = new Date(),
}: {
  record: PlayerRecord
  now?: Date
}): PublicRecord {
  const from = windowStart({ now })
  const to = localDateString(now)
  const recentEvents = record.events.filter((e) => e.date >= from && e.date <= to)
  const { matches } = recordTotals({ events: recentEvents })
  const total = matches.won + matches.lost + matches.draws
  const enough = total >= PUBLIC_MIN_MATCHES
  return {
    events: recentEvents.length,
    matches: enough ? { won: matches.won, lost: matches.lost, total } : null,
    bestFinish: enough
      ? bestOf({ places: recentEvents.flatMap((e) => placeOf({ result: e.result }) ?? []) })
      : null,
    recent: record.events.slice(0, 3).map((e) => ({
      eventId: e.eventId,
      date: e.date,
      name: e.name,
      presetId: e.presetId,
      place: placeOf({ result: e.result }),
    })),
  }
}

// ── C-3 ──────────────────────────────────────────────────────────────────────

export type UpcomingEvent = { eventId: string; name: string; date: string; playerIds: string[] }

/** Events not yet finished that the player is registered for, soonest first, with who else is. */
export function registeredUpcoming({
  playerId,
  tournaments,
  registrations,
  now = new Date(),
}: {
  playerId: string
  tournaments: readonly RecordTournament[]
  registrations: readonly RecordRegistration[]
  now?: Date
}): UpcomingEvent[] {
  const registered = groupBy({
    items: registrations.filter((r) => r.status === 'registered'),
    key: (r) => String(r.tournamentId),
  })
  return tournaments
    .filter((t) => !isEventFinished({ tournament: t, now }))
    .map((t) => ({
      eventId: t.id,
      name: t.name,
      date: t.date,
      playerIds: (registered.get(t.id) ?? []).map((r) => String(r.playerId)),
    }))
    .filter((e) => e.playerIds.includes(playerId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId))
}

export type SharedWith = {
  events: number
  asPartner: number
  asOpponent: number
  last: { eventId: string; name: string; date: string } | null
  nextTogether: { eventId: string; name: string; date: string } | null
  leaguePartner: { leagueId: string; name: string } | null
}

const matchesAs = ({
  entry,
  otherId,
  as,
}: {
  entry: EventEntry
  otherId: string
  as: PlayedWith['as']
}) => entry.playedWith.find((p) => p.playerId === otherId && p.as === as)?.matches ?? 0

/** You and them (C-3), from the viewer's own record. Null when nothing is shared. */
export function sharedWith({
  otherId,
  record,
  upcoming,
  leagues,
}: {
  otherId: string
  record: PlayerRecord
  upcoming: readonly UpcomingEvent[]
  leagues: readonly LeagueEntry[]
}): SharedWith | null {
  const together = record.events.filter((e) => e.tookPartWith.includes(otherId))
  const next = upcoming.find((e) => e.playerIds.includes(otherId))
  const league = leagues.find((l) => l.partnerId === otherId)
  if (together.length === 0 && !next && !league) return null
  const sum = (as: PlayedWith['as']) =>
    together.reduce((n, entry) => n + matchesAs({ entry, otherId, as }), 0)
  const ref = (e: { eventId: string; name: string; date: string }) => ({
    eventId: e.eventId,
    name: e.name,
    date: e.date,
  })
  return {
    events: together.length,
    asPartner: sum('partner'),
    asOpponent: sum('opponent'),
    last: together[0] ? ref(together[0]) : null,
    nextTogether: next ? ref(next) : null,
    leaguePartner: league ? { leagueId: league.leagueId, name: league.name } : null,
  }
}

// ── C-4 ──────────────────────────────────────────────────────────────────────

export type PersonRecord = { playerId: string; matches: number } & WinLoss

const byMatchesThenWon = (a: PersonRecord, b: PersonRecord) =>
  b.matches - a.matches || b.won - a.won || a.playerId.localeCompare(b.playerId)

/** Partner and opponent records, from `buildPlayerStats` (C-4). Own profile only. */
export function partnerRecords({
  stats,
  players,
}: {
  stats: Pick<PlayerStats, 'partners' | 'h2h'>
  players: readonly RecordPlayer[]
}): { partners: PersonRecord[]; opponents: PersonRecord[] } {
  const members = new Set(players.filter(isSelectablePlayer).map((p) => String(p.id)))
  const partners = Object.entries(stats.partners).map(([playerId, r]) => ({
    playerId,
    matches: r.games,
    won: r.wins,
    lost: r.losses,
    draws: r.games - r.wins - r.losses,
  }))
  const opponents = Object.entries(stats.h2h).map(([playerId, r]) => ({
    playerId,
    matches: r.won + r.lost + r.draws,
    ...r,
  }))
  const keep = (rows: PersonRecord[]) =>
    rows.filter((r) => members.has(r.playerId)).sort(byMatchesThenWon)
  return { partners: keep(partners), opponents: keep(opponents) }
}
