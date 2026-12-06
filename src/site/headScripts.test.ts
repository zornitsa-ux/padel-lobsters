import { describe, expect, it } from 'vitest'
import { hasStoredSession } from '../lib/storedSession'
import { groupLinkScript, memberRedirectScript } from './headScripts'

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

describe('groupLinkScript', () => {
  async function tap({ response }: { response: { ok: boolean; body?: unknown } | 'fails' }) {
    let handler: (e: unknown) => void = () => {}
    const tab = {
      opener: {} as unknown,
      location: { href: '' },
      closed: false,
      close: () => (tab.closed = true),
    }
    const assigned: string[] = []
    const link = { href: '/home' }
    const document = { addEventListener: (_: string, fn: typeof handler) => (handler = fn) }
    const window = { open: () => tab }
    const location = { assign: (url: string) => assigned.push(url) }
    const fetch = async () => {
      if (response === 'fails') throw new Error('offline')
      return { ok: response.ok, json: async () => response.body }
    }
    new Function(
      'document',
      'window',
      'location',
      'fetch',
      groupLinkScript({ supabaseUrl: 'https://db', anonKey: 'k' }),
    )(document, window, location, fetch)
    let prevented = false
    handler({ target: { closest: () => link }, preventDefault: () => (prevented = true) })
    await new Promise((r) => setTimeout(r, 0))
    return { tab, assigned, prevented }
  }

  it('opens the group in the new tab, without a handle back to the site', async () => {
    const { tab, prevented } = await tap({
      response: { ok: true, body: 'https://chat.whatsapp.com/x' },
    })
    expect(prevented).toBe(true)
    expect(tab.location.href).toBe('https://chat.whatsapp.com/x')
    expect(tab.opener).toBeNull()
  })

  it.each([{ ok: false }, { ok: true, body: null }, 'fails' as const])(
    'falls back to the app when the link can’t be fetched (%j)',
    async (response) => {
      const { tab, assigned } = await tap({ response })
      expect(tab.closed).toBe(true)
      expect(assigned).toEqual(['/home'])
    },
  )
})
