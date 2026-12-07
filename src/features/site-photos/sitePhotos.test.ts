import { describe, expect, it } from 'vitest'
import { cleanAlt, parseSitePhotos, sitePhotoPaths } from './sitePhotos'

const photo = {
  small: 'site/group/a-800.webp',
  large: 'site/group/a-1600.webp',
  alt: 'Players on court',
  width: 1600,
  height: 1067,
}

describe('parseSitePhotos', () => {
  it('keeps the known slots that hold a whole photo', () => {
    const value = { group: photo, action: { small: 'x' }, banner: photo }
    expect(parseSitePhotos({ value })).toEqual({ group: photo })
  })

  it('reads anything else as no photos', () => {
    expect(parseSitePhotos({ value: null })).toEqual({})
    expect(parseSitePhotos({ value: [photo] })).toEqual({})
  })
})

describe('sitePhotoPaths', () => {
  it('names both sizes under the slot, by file id', () => {
    expect(sitePhotoPaths({ slot: 'social-1', fileId: 'abc' })).toEqual({
      small: 'site/social-1/abc-800.webp',
      large: 'site/social-1/abc-1600.webp',
    })
  })
})

describe('cleanAlt', () => {
  it('trims and joins runs of whitespace', () => {
    expect(cleanAlt({ alt: '  Players   on\ncourt ' })).toBe('Players on court')
  })
})
