import { describe, expect, it } from 'vitest'
import { hasStoredSession } from '../lib/storedSession'
import { memberRedirectScript } from './headScripts'

const memoryStorage = (keys: string[]) => ({
  length: keys.length,
  key: (i: number) => keys[i] ?? null,
})

function runRedirect({
  search = '',
  hash = '',
  storage,
}: {
  search?: string
  hash?: string
  storage: Pick<Storage, 'length' | 'key'> | 'throws'
}): string | null {
  let target: string | null = null
  const location = { search, hash, replace: (url: string) => (target = url) }
  const localStorage =
    storage === 'throws'
      ? new Proxy(
          {},
          {
            get: () => {
              throw new Error('blocked')
            },
          },
        )
      : storage
  new Function('location', 'localStorage', memberRedirectScript())(location, localStorage)
  return target
}

describe('memberRedirectScript', () => {
  it.each([
    [['sb-abc-auth-token'], '/home'],
    [['theme', 'sb-abc-auth-token'], '/home'],
    [['theme'], null],
    [[], null],
  ])('agrees with hasStoredSession for %j', (keys, expected) => {
    const storage = memoryStorage(keys)
    expect(runRedirect({ storage })).toBe(expected)
    expect(hasStoredSession({ storage })).toBe(expected !== null)
  })

  it('keeps the query and hash when it sends a member on', () => {
    expect(
      runRedirect({ search: '?src=ig', hash: '#top', storage: memoryStorage(['sb-x-auth-token']) }),
    ).toBe('/home?src=ig#top')
  })

  it.each(['#access_token=abc&type=magiclink', '#error_description=expired'])(
    'sends a sign-in link that landed on / to the app: %s',
    (hash) => {
      expect(runRedirect({ hash, storage: 'throws' })).toBe(`/home${hash}`)
    },
  )

  it('sends the code from a sign-in link on', () => {
    expect(runRedirect({ search: '?code=abc', storage: memoryStorage([]) })).toBe('/home?code=abc')
  })

  it('leaves a visitor on the page when storage is blocked', () => {
    expect(runRedirect({ storage: 'throws' })).toBeNull()
  })
})
