import { describe, expect, it } from 'vitest'
import { cappedScore, isUnambiguousEntry, scoreLimits } from './scoreLimits'

const AMERICANO = scoreLimits({ maxTotal: null })
const TO_24 = scoreLimits({ maxTotal: 24 })

describe('scoreLimits', () => {
  it('caps each side at 15 with no match total, and at the total with one', () => {
    expect(AMERICANO).toEqual({ maxSide: 15, maxTotal: null })
    expect(TO_24).toEqual({ maxSide: 24, maxTotal: 24 })
  })
})

describe('isUnambiguousEntry', () => {
  it.each([
    ['0', 15, false],
    ['1', 15, false],
    ['2', 15, true],
    ['9', 15, true],
    ['12', 15, true],
    ['0', 24, false],
    ['1', 24, false],
    ['2', 24, false],
    ['3', 24, true],
    ['22', 24, true],
    ['', 24, false],
  ])('%s with sides up to %i: %s', (value, maxSide, expected) => {
    expect(isUnambiguousEntry({ value, maxSide })).toBe(expected)
  })
})

describe('cappedScore', () => {
  it('holds each side to the cap with no match total', () => {
    expect(cappedScore({ score1: 16, score2: 4, limits: AMERICANO })).toEqual({
      score1: 15,
      score2: 4,
    })
  })

  it('takes 22–2 and 12–12 to 24', () => {
    expect(cappedScore({ score1: 22, score2: 2, limits: TO_24 })).toEqual({ score1: 22, score2: 2 })
    expect(cappedScore({ score1: 12, score2: 12, limits: TO_24 })).toEqual({
      score1: 12,
      score2: 12,
    })
  })

  it('takes a total under 24 (the time cap)', () => {
    expect(cappedScore({ score1: 10, score2: 7, limits: TO_24 })).toEqual({ score1: 10, score2: 7 })
  })

  it('refuses a total over 24', () => {
    expect(cappedScore({ score1: 22, score2: 3, limits: TO_24 })).toBeNull()
  })

  it('holds one side to 24', () => {
    expect(cappedScore({ score1: 30, score2: 0, limits: TO_24 })).toEqual({ score1: 24, score2: 0 })
  })
})
