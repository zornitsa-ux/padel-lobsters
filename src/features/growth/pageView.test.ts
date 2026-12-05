import { describe, expect, it } from 'vitest'
import { pageView } from './pageView'

const origin = 'https://padelobsters.nl'
const me = '0b0c4a1e-1111-4222-8333-944455556666'
const other = 'f00dcafe-aaaa-4bbb-8ccc-dddddddddddd'
const member = (path: string) => pageView({ url: origin + path, signedIn: true, ownId: me })
const guest = (path: string) => pageView({ url: origin + path, signedIn: false, ownId: null })

describe('pageView, signed out', () => {
  it('sends the funnel pages as before, IDs included', () => {
    expect(guest('/events/42/info')).toBe(`${origin}/events/42/info`)
    expect(guest('/home')).toBe(`${origin}/home`)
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

  it('collapses an ID-like segment on any other route', () => {
    expect(member(`/someday/${other}/x/123`)).toBe(`${origin}/m/someday/:id/x/:id`)
  })

  it('copes with a path segment named like an object property', () => {
    expect(member('/constructor/abc')).toBe(`${origin}/m/constructor/abc`)
    expect(member('/__proto__/x')).toBe(`${origin}/m/__proto__/x`)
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
