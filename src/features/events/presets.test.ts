import { describe, expect, it } from 'vitest'
import {
  AMERICANO_PRESET,
  addsMatchPointsToStats,
  KING_OF_THE_COURT_PRESET,
  MEXICANO_PRESET,
  PRESETS,
  SIGNUP_ONLY_PRESET,
  drawsEachRound,
  hasSchedule,
  maxMatchTotal,
  playsOnCourt,
  presetFor,
  ranksEntries,
  ratingsOn,
  reachesSealed,
  recordsMatches,
  ranksByAverage,
  revealsStandings,
  runsOscars,
  savesPlacings,
  showsStandingsLive,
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

  it('plays Americano, King of the Court and Mexicano on court, and not Signup only', () => {
    expect(playsOnCourt(AMERICANO_PRESET)).toBe(true)
    expect(playsOnCourt(KING_OF_THE_COURT_PRESET)).toBe(true)
    expect(playsOnCourt(MEXICANO_PRESET)).toBe(true)
    expect(playsOnCourt(SIGNUP_ONLY_PRESET)).toBe(false)
  })

  it('describes Mexicano as an unrated solo format drawn each round, to 24, standings live', () => {
    const p = presetFor({ format: 'mexicano' })
    expect(p).toBe(MEXICANO_PRESET)
    expect(p.entry).toBe('individual')
    expect(parts(p)).toEqual([true, true, false, false, false, true, true])
    expect(drawsEachRound(p)).toBe(true)
    expect(showsStandingsLive(p)).toBe(true)
    expect(ranksByAverage(p)).toBe(true)
    expect(maxMatchTotal(p)).toBe(24)
  })

  it('draws, caps and ranks by average for Mexicano only', () => {
    for (const p of [AMERICANO_PRESET, KING_OF_THE_COURT_PRESET, SIGNUP_ONLY_PRESET]) {
      expect([drawsEachRound(p), showsStandingsLive(p), ranksByAverage(p)]).toEqual([
        false,
        false,
        false,
      ])
      expect(maxMatchTotal(p)).toBeNull()
    }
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

  it.each([undefined, null, '', 'bingo'])('falls back to Americano for format %s', (format) => {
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
    // Standings come from scores (revealed or live) or placings (shown on save).
    expect(revealsStandings(p) || showsStandingsLive(p)).toBe(recordsMatches(p))
    // Only a preset with recorded matches has scores to cap.
    if (maxMatchTotal(p) != null) expect(recordsMatches(p)).toBe(true)
    expect(ranksEntries(p)).toBe(recordsMatches(p) || savesPlacings(p))
  })
})

describe('addsMatchPointsToStats', () => {
  it('adds points per match, not Mexicano points to 24 or other presets', () => {
    expect(PRESETS.map((p) => [p.id, addsMatchPointsToStats(p)])).toEqual([
      ['americano', true],
      ['king_of_the_court', false],
      ['signup_only', false],
      ['mexicano', false],
    ])
    expect(addsMatchPointsToStats({ format: null })).toBe(true)
  })
})

describe('reachesSealed', () => {
  it('holds for a schedule drawn up front, not one drawn each round', () => {
    expect(PRESETS.map((p) => [p.id, reachesSealed(p)])).toEqual([
      ['americano', true],
      ['king_of_the_court', false],
      ['signup_only', false],
      ['mexicano', false],
    ])
    expect(reachesSealed({ format: null })).toBe(true)
  })
})
