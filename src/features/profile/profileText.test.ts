import { describe, expect, it } from 'vitest'
import { furthestLabel, ordinal, resultLabel, sideLabel, winRate } from './profileText'

describe('profileText', () => {
  it('writes ordinals, teens included', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map((n) => ordinal({ n }))).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '112th',
    ])
  })

  it('writes a result as place and W–L, or Played', () => {
    expect(
      resultLabel({ result: { kind: 'placed', place: 2, of: 12, won: 3, lost: 2, draws: 1 } }),
    ).toBe('2nd of 12 · 3W 2L 1D')
    expect(
      resultLabel({ result: { kind: 'placed', place: 1, of: 6, won: 0, lost: 0, draws: 0 } }),
    ).toBe('1st of 6')
    expect(resultLabel({ result: { kind: 'played', won: 0, lost: 0, draws: 0 } })).toBe('Played')
  })

  it('reads a won silver final as the silver final, with no winner', () => {
    expect(furthestLabel({ furthest: 'silver_final' })).toBe('Silver final')
    expect(furthestLabel({ furthest: 'champion' })).toBe('Champions')
  })

  it('has no win % without matches', () => {
    expect(winRate({ won: 0, lost: 0, draws: 0 })).toBeNull()
    expect(winRate({ won: 2, lost: 1, draws: 0 })).toBe(67)
  })

  it('names the side, or nothing when none is set', () => {
    expect(sideLabel({ position: 'drive' })).toBe('Left side')
    expect(sideLabel({ position: '' })).toBeNull()
  })
})
