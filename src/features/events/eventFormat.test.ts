import { describe, expect, it } from 'vitest'
import { FORMAT_OPTIONS, formatOptionLabel, hasLiveScores } from './eventFormat'

describe('hasLiveScores', () => {
  it('syncs an Americano event until it completes', () => {
    expect(hasLiveScores({ status: 'active', format: 'lobster_matching' })).toBe(true)
    expect(hasLiveScores({ status: 'completed', format: 'lobster_matching' })).toBe(false)
  })

  it('never syncs King of the Court, which records no matches', () => {
    expect(hasLiveScores({ status: 'active', format: 'king_of_court' })).toBe(false)
  })
})

describe('Mexicano (EV15)', () => {
  it('syncs scores live, as it never completes', () => {
    expect(hasLiveScores({ status: 'active', format: 'mexicano' })).toBe(true)
  })

  it('is not offered in the form until the draw exists (EV16)', () => {
    expect(FORMAT_OPTIONS.map((o) => o.value)).not.toContain('mexicano')
    expect(FORMAT_OPTIONS.map((o) => o.value)).toContain('lobster_matching')
  })

  it('names a saved Mexicano', () => {
    expect(formatOptionLabel({ format: 'mexicano' })).toBe('Mexicano')
  })
})
