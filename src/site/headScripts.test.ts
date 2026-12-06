import { describe, expect, it } from 'vitest'
import { hasStoredSession } from '../lib/storedSession'
import {
  analyticsScript,
  groupLinkScript,
  MEMBER_STYLE,
  memberClassScript,
  memberRedirectScript,
} from './headScripts'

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
  const window: { __toApp?: boolean } = {}
  new Function('location', 'localStorage', 'window', memberRedirectScript())(
    location,
    localStorage,
    window,
  )
  if (target) expect(window.__toApp).toBe(true)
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
    const search = '?code=0b5c6f1e-2a3d-4e5f-8a9b-0c1d2e3f4a5b'
    expect(runRedirect({ search, storage: memoryStorage([]) })).toBe(`/home${search}`)
  })

  it('leaves other codes, such as a promo code, on the page', () => {
    expect(runRedirect({ search: '?code=SUMMER', storage: memoryStorage([]) })).toBeNull()
  })

  it('leaves a visitor on the page when storage is blocked', () => {
    expect(runRedirect({ storage: 'throws' })).toBeNull()
  })
})

describe('memberClassScript', () => {
  const classAfter = (localStorage: unknown): string => {
    const document = { documentElement: { className: 'x' } }
    new Function('localStorage', 'document', memberClassScript())(localStorage, document)
    return document.documentElement.className
  }

  it.each([
    [['sb-abc-auth-token'], 'x member'],
    [['theme', 'sb-abc-auth-token'], 'x member'],
    [['theme'], 'x'],
    [[], 'x'],
  ])('agrees with hasStoredSession for %j', (keys, expected) => {
    const storage = memoryStorage(keys)
    expect(classAfter(storage)).toBe(expected)
    expect(hasStoredSession({ storage })).toBe(expected !== 'x')
  })

  it('leaves the server card showing when storage is blocked', () => {
    const blocked = new Proxy(
      {},
      {
        get: () => {
          throw new Error('blocked')
        },
      },
    )
    expect(classAfter(blocked)).toBe('x')
  })

  it('hides what the server drew from a member', () => {
    expect(MEMBER_STYLE).toBe('html.member #site-ssr{display:none}')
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

describe('analyticsScript', () => {
  const beforeSendFor = (window: { __toApp?: boolean }) => {
    const calls: unknown[][] = []
    const win = Object.assign(window, { va: (...args: unknown[]) => calls.push(args) })
    new Function('window', 'va', analyticsScript())(win, win.va)
    return calls[0][1] as (e: { url: string }) => { url: string } | null
  }

  it('drops the query string and hash', () => {
    expect(beforeSendFor({})({ url: 'https://padelobsters.nl/?email=a#b' })).toEqual({
      url: 'https://padelobsters.nl/',
    })
  })

  it("doesn't count a member on their way to the app", () => {
    expect(beforeSendFor({ __toApp: true })({ url: 'https://padelobsters.nl/' })).toBeNull()
  })
})
