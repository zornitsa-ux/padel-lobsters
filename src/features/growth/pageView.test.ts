import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { pageView, PATH_WORDS } from './pageView'
import { GROUP_SETTINGS_PATH } from '../settings/settingsHelpers'
import { TEAM_INVITES_PATH, FINISH_ACCOUNT_PATH } from '../events/invites/inviteRoutes'
import { LEVELLING_PATH } from '../levelling/levellingRoutes'
import { DESIGN_GALLERY_PATH } from '../../lib/designGallery'
import { GOODBYE_PATH } from '../account-deletion/accountDeletionRoutes'

const origin = 'https://padelobsters.nl'
const me = '0b0c4a1e-1111-4222-8333-944455556666'
const other = 'f00dcafe-aaaa-4bbb-8ccc-dddddddddddd'
const member = (path: string) => pageView({ url: origin + path, signedIn: true, ownId: me })
const guest = (path: string) => pageView({ url: origin + path, signedIn: false, ownId: null })

describe('pageView, signed out', () => {
  it('sends the funnel pages as before, IDs included', () => {
    expect(guest('/events/42/info')).toBe(`${origin}/events/42/info`)
    expect(guest('/home?signin=1')).toBe(`${origin}/home`)
  })

  it('sends nothing for member pages', () => {
    expect(guest('/community')).toBeNull()
    expect(guest('/events/42/results')).toBeNull()
  })
})

describe('pageView, signed in', () => {
  it('sends every page under /m, apart from the funnel', () => {
    expect(member('/home')).toBe(`${origin}/m/home`)
    expect(member('/community')).toBe(`${origin}/m/community`)
    expect(member('/account')).toBe(`${origin}/m/account`)
    expect(member('/account/profile')).toBe(`${origin}/m/account/profile`)
  })

  it('sends your own profile as /community/me and anyone else as :id', () => {
    expect(member(`/community/${me}`)).toBe(`${origin}/m/community/me`)
    expect(member(`/community/${other}`)).toBe(`${origin}/m/community/:id`)
  })

  it('collapses IDs after events, league and transfer, numeric or UUID', () => {
    expect(member('/events/42/results')).toBe(`${origin}/m/events/:id/results`)
    expect(member(`/events/${other}`)).toBe(`${origin}/m/events/:id`)
    expect(member('/league/7/manage')).toBe(`${origin}/m/league/:id/manage`)
    expect(member(`/transfer/${other}`)).toBe(`${origin}/m/transfer/:id`)
  })

  it('keeps fixed children', () => {
    expect(member('/community/shop')).toBe(`${origin}/m/community/shop`)
    expect(member('/league/seasons')).toBe(`${origin}/m/league/seasons`)
  })

  it('sends any segment that is not a known path word as :id', () => {
    expect(member(`/someday/${other}/x/123`)).toBe(`${origin}/m/:id/:id/:id/:id`)
    expect(member('/events/a-name-or-slug/info')).toBe(`${origin}/m/events/:id/info`)
    expect(member('/x/someone%40mail.nl')).toBe(`${origin}/m/:id/:id`)
    expect(member('/constructor/__proto__')).toBe(`${origin}/m/:id/:id`)
  })

  it('knows every fixed word in the app routes', () => {
    const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')
    const literals = [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1])
    const constants = [
      GROUP_SETTINGS_PATH,
      TEAM_INVITES_PATH,
      FINISH_ACCOUNT_PATH,
      LEVELLING_PATH,
      DESIGN_GALLERY_PATH,
      GOODBYE_PATH,
    ]
    const words = [...literals, ...constants]
      .flatMap((path) => path.split('/'))
      .filter((w) => w !== '' && w !== '*' && !w.startsWith(':') && w !== '..')
    expect(words.length).toBeGreaterThan(20)
    expect(words.filter((w) => !PATH_WORDS.has(w))).toEqual([])
  })

  it('never treats own ID as "me" outside community', () => {
    expect(member(`/transfer/${me}`)).toBe(`${origin}/m/transfer/:id`)
  })

  it('drops the query string, hash and a trailing slash', () => {
    expect(member('/community/shop/?tab=orders#x')).toBe(`${origin}/m/community/shop`)
    expect(member('/events/42/manage?section=payments')).toBe(`${origin}/m/events/:id/manage`)
  })

  it('sends nothing for auth links', () => {
    expect(member('/auth/confirm?token_hash=x&type=magiclink')).toBeNull()
  })

  it('sends nothing for an unparseable URL', () => {
    expect(pageView({ url: 'not a url', signedIn: true, ownId: me })).toBeNull()
  })
})
