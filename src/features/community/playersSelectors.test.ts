import { describe, expect, it } from 'vitest'
import {
  buildFirstNameCount,
  getDisplayName,
  nearLevel,
  playsSide,
  sortPlayersNewestFirst,
} from './playersSelectors'

const roster = [
  { id: '1', name: 'Sam Lee' },
  { id: '2', name: 'Sam Kay' },
  { id: '3', name: 'Ines Vale' },
  { id: '4', name: 'Anonymous Octopus #6' },
  { id: '5', name: 'Anonymous Crab #7' },
  { id: '6', name: 'Anonymous Smith' },
]
const counts = buildFirstNameCount(roster)

describe('getDisplayName', () => {
  it('uses the first name when it is unique', () => {
    expect(getDisplayName('Ines Vale', counts)).toBe('Ines')
    expect(getDisplayName('Anonymous Smith', counts)).toBe('Anonymous')
  })

  it('adds an initial when first names clash', () => {
    expect(getDisplayName('Sam Lee', counts)).toBe('Sam L')
  })

  it('keeps a deleted account’s name whole', () => {
    expect(getDisplayName('Anonymous Octopus #6', counts)).toBe('Anonymous Octopus #6')
    expect(getDisplayName('Anonymous Crab #7', counts)).toBe('Anonymous Crab #7')
  })

  it('shows ? for a missing name', () => {
    expect(getDisplayName('', counts)).toBe('?')
  })
})

describe('Community filters', () => {
  it('a both-sides player shows under either side; no side under neither', () => {
    expect(playsSide({ preferredPosition: 'drive' }, 'left')).toBe(true)
    expect(playsSide({ preferredPosition: 'drive' }, 'right')).toBe(false)
    expect(playsSide({ preferredPosition: 'both' }, 'right')).toBe(true)
    expect(playsSide({ preferredPosition: '' }, 'left')).toBe(false)
  })

  it('near your level is within half a level either way, edges included', () => {
    expect(nearLevel({ player: { playtomicLevel: 3 }, level: 2.5 })).toBe(true)
    expect(nearLevel({ player: { playtomicLevel: 2.3 }, level: 2.8 })).toBe(true)
    expect(nearLevel({ player: { playtomicLevel: 3.31 }, level: 2.8 })).toBe(false)
    expect(nearLevel({ player: { playtomicLevel: 2.29 }, level: 2.8 })).toBe(false)
  })

  it('nobody is near when either level is missing', () => {
    expect(nearLevel({ player: { playtomicLevel: null }, level: 2.5 })).toBe(false)
    expect(nearLevel({ player: { playtomicLevel: 0 }, level: 0.4 })).toBe(false)
    expect(nearLevel({ player: { playtomicLevel: 2.5 }, level: null })).toBe(false)
  })
})

describe('sortPlayersNewestFirst', () => {
  it('puts the newest member first and one with no readable join date last', () => {
    const players = [
      { id: 'a', name: 'Old', created_at: '2025-01-01T00:00:00Z' },
      { id: 'b', name: 'None', created_at: null },
      { id: 'd', name: 'Bad', created_at: 'not a date' },
      { id: 'c', name: 'New', created_at: '2026-11-01T00:00:00Z' },
    ]
    expect(sortPlayersNewestFirst(players).map((p) => p.id)).toEqual(['c', 'a', 'b', 'd'])
  })
})
