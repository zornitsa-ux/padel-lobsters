import { describe, expect, it } from 'vitest'
import cases from '../../../supabase/tests/event_participants_cases.json'
import { mkRegistration } from '../../test/factories'
import { attendanceStreak, eventIdsPlayedIn, eventParticipantIds } from './eventParticipants'

type CasePlayer = string | { name: string; guest?: boolean }
type ParticipantsCase = {
  name: string
  players: CasePlayer[]
  registrations: { player: string; status?: string; noShow?: boolean }[]
  matches: { team1: string[]; team2: string[] }[]
  participants: string[]
}

// The same cases supabase/tests/event_participants.sh runs through private.event_participants.
describe('eventParticipantIds: shared cases (C-15)', () => {
  it.each(cases.cases as ParticipantsCase[])('$name', (c) => {
    const players = c.players.map((p) =>
      typeof p === 'string'
        ? { id: p, status: 'active' }
        : { id: p.name, status: p.guest ? 'guest' : 'active' },
    )
    const registrations = c.registrations.map((r, i) =>
      mkRegistration({
        id: `r${i}`,
        playerId: r.player,
        status: r.status ?? 'registered',
        noShowAt: r.noShow ? '2026-12-05T19:30:00Z' : null,
      }),
    )
    const matches = c.matches.map((m) => ({ team1Ids: m.team1, team2Ids: m.team2 }))
    expect(eventParticipantIds({ registrations, matches, players }).sort()).toEqual(
      [...c.participants].sort(),
    )
  })
})

describe('attendanceStreak (C-15)', () => {
  const finishedEvents = [
    { id: 'e3', date: '2026-11-21' },
    { id: 'e2', date: '2026-11-14' },
    { id: 'e1', date: '2026-11-07' },
  ]
  const reg = (tournamentId: string, extra = {}) =>
    mkRegistration({ id: `r-${tournamentId}`, playerId: 'me', tournamentId, ...extra })

  it('counts the run of events taken part in, newest first', () => {
    const registrations = [reg('e3'), reg('e2')]
    expect(
      attendanceStreak({ playerId: 'me', finishedEvents, registrations, playedIn: new Set() }),
    ).toBe(2)
  })

  it('a no-show night breaks the run', () => {
    const registrations = [reg('e3'), reg('e2', { noShowAt: '2026-11-14T19:30:00Z' }), reg('e1')]
    expect(
      attendanceStreak({ playerId: 'me', finishedEvents, registrations, playedIn: new Set() }),
    ).toBe(1)
  })

  it('a night as a sub counts', () => {
    const registrations = [reg('e3'), reg('e1')]
    expect(
      attendanceStreak({
        playerId: 'me',
        finishedEvents,
        registrations,
        playedIn: new Set(['e2']),
      }),
    ).toBe(3)
  })
})

describe('eventIdsPlayedIn', () => {
  it('lists the events the player has a match in', () => {
    const matches = [
      { tournamentId: 'e1', team1Ids: ['me', 'a'], team2Ids: ['b', 'c'] },
      { tournamentId: 'e2', team1Ids: ['a', 'b'], team2Ids: ['c', 'd'] },
      { tournamentId: 'e3', team1Ids: ['a', 'b'], team2Ids: ['c', 'me'] },
    ]
    expect([...eventIdsPlayedIn({ playerId: 'me', matches })].sort()).toEqual(['e1', 'e3'])
  })
})

describe('attendanceStreak: two events on one date', () => {
  it('orders them by id, so the answer is the same every time', () => {
    const finishedEvents = [
      { id: 'b', date: '2026-11-21' },
      { id: 'a', date: '2026-11-21' },
    ]
    const registrations = [mkRegistration({ id: 'r', playerId: 'me', tournamentId: 'a' })]
    const args = { playerId: 'me', registrations, playedIn: new Set<string>() }
    expect(attendanceStreak({ ...args, finishedEvents })).toBe(1)
    expect(attendanceStreak({ ...args, finishedEvents: [...finishedEvents].reverse() })).toBe(1)
  })
})
