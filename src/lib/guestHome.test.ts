import { describe, expect, it } from 'vitest'
import { APP_SIGN_IN, guestHomeGoesToSite, siteHomeUrl } from './guestHome'

const at = (url: string) => {
  const { pathname, search, hash } = new URL(url, 'https://padelobsters.nl')
  return guestHomeGoesToSite({ pathname, search, hash })
}

describe('guestHomeGoesToSite', () => {
  it('sends a plain /home to the site', () => {
    for (const url of ['/home', '/home/', '/home?src=ig', '/home#top']) {
      expect(at(url)).toBe(true)
    }
  })

  it('keeps a visitor who came to sign in or sign up', () => {
    for (const url of [APP_SIGN_IN, '/home?signin=1&email=a%40b.nl', '/home?signup=1']) {
      expect(at(url)).toBe(false)
    }
  })

  it('keeps a URL that carries sign-in tokens', () => {
    for (const url of [
      '/home#access_token=x&refresh_token=y',
      '/home?token_hash=x&type=magiclink',
      '/home#error=access_denied&error_description=expired',
      '/home?code=0123abcd-0000-4000-8000-000000000000',
    ]) {
      expect(at(url)).toBe(false)
    }
  })

  it('leaves every other path alone', () => {
    for (const url of ['/', '/events', '/community', '/homer', '/home/news']) {
      expect(at(url)).toBe(false)
    }
  })
})

describe('siteHomeUrl', () => {
  it('keeps the query string', () => {
    expect(siteHomeUrl({ search: '' })).toBe('/')
    expect(siteHomeUrl({ search: '?utm_source=ig' })).toBe('/?utm_source=ig')
  })
})
