import { describe, expect, it } from 'vitest'
import { OWN_PROFILE_PATH, profilePath } from './profilePath'

describe('profilePath', () => {
  it('sends your own id to your profile', () => {
    expect(profilePath({ playerId: 'me', ownId: 'me' })).toBe(OWN_PROFILE_PATH)
  })

  it("sends someone else's id, or any id when signed out, to Community", () => {
    expect(profilePath({ playerId: 'ann', ownId: 'me' })).toBe('/community/ann')
    expect(profilePath({ playerId: 'ann', ownId: null })).toBe('/community/ann')
  })
})
