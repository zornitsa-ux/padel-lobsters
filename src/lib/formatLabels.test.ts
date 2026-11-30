import { describe, expect, it } from 'vitest'
import { formatLabel } from './formatLabels'

describe('formatLabel', () => {
  it('names each preset format', () => {
    expect(formatLabel('lobster_matching')).toBe('Americano - Lobster Matching')
    expect(formatLabel('king_of_court')).toBe('King of the Court')
  })

  it('names no format for a signup-only event (EV-D9)', () => {
    expect(formatLabel('signup_only')).toBe('')
  })

  it('keeps the legacy names', () => {
    expect(formatLabel('roundrobin')).toBe('Round Robin')
  })

  it('passes unknown keys straight through', () => {
    expect(formatLabel('padel_royale')).toBe('padel_royale')
    expect(formatLabel('constructor')).toBe('constructor')
  })
})
