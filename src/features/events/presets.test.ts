import { describe, expect, it } from 'vitest'
import {
  AMERICANO_PRESET,
  KING_OF_THE_COURT_PRESET,
  PRESETS,
  SIGNUP_ONLY_PRESET,
  hasSchedule,
  playsOnCourt,
  presetFor,
  ranksEntries,
  ratingsOn,
  recordsMatches,
  revealsStandings,
  runsOscars,
  savesPlacings,
} from './presets'

const parts = (p: Parameters<typeof presetFor>[0]) =>
  [
    hasSchedule,
    recordsMatches,
    ratingsOn,
    revealsStandings,
    savesPlacings,
    ranksEntries,
    runsOscars,
  ].map((part) => part(p))

describe('presets', () => {
  it('describes Americano as a rated, revealed, solo format with recorded matches', () => {
    const p = presetFor({ format: 'lobster_matching' })
    expect(p).toBe(AMERICANO_PRESET)
    expect(p.entry).toBe('individual')
    expect([recordsMatches(p), ratingsOn(p), revealsStandings(p), savesPlacings(p)]).toEqual([
      true,
      true,
      true,
      false,
    ])
  })

  it('describes King of the Court as an unrated team format ranked by saved placings', () => {
    const p = presetFor({ format: 'king_of_court' })
    expect(p).toBe(KING_OF_THE_COURT_PRESET)
    expect(p.entry).toBe('team')
    expect([recordsMatches(p), ratingsOn(p), revealsStandings(p), savesPlacings(p)]).toEqual([
      false,
      false,
      false,
      true,
    ])
  })

  it('plays Americano and King of the Court on court, and not Signup only', () => {
    expect(playsOnCourt(AMERICANO_PRESET)).toBe(true)
    expect(playsOnCourt(KING_OF_THE_COURT_PRESET)).toBe(true)
    expect(playsOnCourt(SIGNUP_ONLY_PRESET)).toBe(false)
  })

  it('describes Signup only as a solo event the app only signs people up for', () => {
    const p = presetFor({ format: 'signup_only' })
    expect(p).toBe(SIGNUP_ONLY_PRESET)
    expect(p.entry).toBe('individual')
    expect(parts(p)).toEqual([false, false, false, false, false, false, false])
  })

  it('gives Americano and King of the Court a schedule, a ranking and the Oscars', () => {
    expect(parts(AMERICANO_PRESET)).toEqual([true, true, true, true, false, true, true])
    expect(parts(KING_OF_THE_COURT_PRESET)).toEqual([true, false, false, false, true, true, true])
  })

  it.each([undefined, null, '', 'mexicano'])('falls back to Americano for format %s', (format) => {
    expect(presetFor({ format })).toBe(AMERICANO_PRESET)
  })

  it('has one preset per format', () => {
    const formats = PRESETS.map((p) => p.format)
    expect(new Set(formats).size).toBe(formats.length)
  })

  // The lifecycle reads a different part for each question; these combinations
  // would leave an event that can never finish or never show its standings.
  it.each(PRESETS)('$id is a coherent set of parts', (p) => {
    // Ratings are applied from match scores.
    if (ratingsOn(p)) expect(recordsMatches(p)).toBe(true)
    // Matches are played to a schedule.
    if (recordsMatches(p)) expect(hasSchedule(p)).toBe(true)
    // Standings come from scores (revealed) or placings (shown on save).
    expect(revealsStandings(p)).toBe(recordsMatches(p))
    expect(ranksEntries(p)).toBe(recordsMatches(p) || savesPlacings(p))
  })
})
