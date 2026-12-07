import { afterEach, describe, expect, it, vi } from 'vitest'

const loadAppShell = vi.fn()
vi.mock('../_lib/appShell.js', () => ({ loadAppShell: () => loadAppShell() }))

// The function loads the card from a bundle built at deploy time
// (scripts/build-function-pages.mjs); here it gets the same code from src/.
const bundleMissing = vi.fn(() => false)
vi.mock('../_lib/eventPageBundle.js', async () => {
  const { renderEventPage } = await import('../../src/site/EventPage')
  return { loadEventPageRenderer: () => (bundleMissing() ? null : renderEventPage) }
})

const jsonLdFails = vi.fn(() => false)
vi.mock('../../src/site/eventJsonLd.js', async (original) => {
  const actual = await original<typeof import('../../src/site/eventJsonLd')>()
  const eventJsonLd: typeof actual.eventJsonLd = (args) => {
    if (jsonLdFails()) throw new Error('boom')
    return actual.eventJsonLd(args)
  }
  return { eventJsonLd }
})

const { default: handler } = await import('../event-preview')

const ID = '00000000-0000-4000-b000-000000000101'
const PAGE = `https://padelobsters.nl/api/event-preview?id=${ID}&tab=info&src=wa`

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Padel Lobsters</title>
    <meta name="description" content="The Amsterdam padel community.">
    <meta property="og:title" content="Padel Lobsters">
    <meta name="twitter:card" content="summary">
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-abc.css">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`

const EVENT = {
  id: ID,
  name: 'Sunday $& mix',
  date: '2099-11-15',
  time: '10:00',
  duration: 90,
  location: 'Club',
  format: 'lobster_matching',
  status: 'upcoming',
  notes: 'Bring <b>water</b>.',
  max_players: 20,
  total_price: 200,
  entry_mode: 'individual',
}

// Answers the two reads: the event row, then its player count.
const mockReads = ({ events, counts = [] }: { events: unknown[]; counts?: unknown[] }) => {
  const fetchMock = vi.fn(async (url: string) =>
    Response.json(url.includes('/tournaments?') ? events : counts),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const stubEnv = () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('event page handler', () => {
  it("serves the event's tags and card inside the app shell, reading only public facts", async () => {
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    const fetchMock = mockReads({ events: [EVENT], counts: [{ registered_count: 17 }] })

    const res = await handler.fetch(new Request(PAGE))
    const html = await res.text()

    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    // The app still loads, and the site-wide tags are replaced, not doubled.
    expect(html).toContain('<script type="module" crossorigin src="/assets/index-abc.js">')
    expect(html.match(/<title>/g)).toHaveLength(1)
    expect(html.match(/og:title/g)).toHaveLength(1)
    expect(html.match(/name="description"/g)).toHaveLength(1)
    expect(html).toContain('<title>Sunday $&#38; mix · Padel Lobsters</title>')
    expect(html).toContain('See the details and join')
    expect(html).toContain(
      `<meta property="og:url" content="https://padelobsters.nl/events/${ID}/info" />`,
    )
    expect(html).toMatch(new RegExp(`/api/event-image\\?id=${ID}&#38;v=\\w+`))
    expect(html).toContain(
      `<link rel="canonical" href="https://padelobsters.nl/events/${ID}/info" />`,
    )
    expect(html).toContain('"@type":"SportsEvent"')
    // No redirect: people and crawlers get the same page.
    expect(html).not.toContain('location.replace')
    expect(html).not.toContain('app=1')

    const card = html.slice(html.indexOf('<div id="root"><div id="site-ssr">'))
    expect(card).toMatch(/<h1[^>]*>Sunday \$&amp; mix<\/h1>/)
    expect(card).toContain('3 spots left')
    expect(card).toContain(`href="/events/${ID}/join?signup=1"`)
    expect(card).toContain('Join to play')
    expect(card).toContain('Bring &lt;b&gt;water&lt;/b&gt;.')
    // Members never see it (C-7).
    expect(html).toContain('html.member #site-ssr{display:none}')
    expect(html.indexOf("className+=' member'")).toBeLessThan(html.indexOf('</head>'))

    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toEqual([
      `https://db.example/rest/v1/tournaments?select=id,name,date,time,duration,location,format,status,notes,max_players,total_price,entry_mode&id=eq.${ID}&limit=1`,
      `https://db.example/rest/v1/public_tournament_registration_counts?select=registered_count&tournament_id=eq.${ID}&limit=1`,
    ])
  })

  it('counts nobody when the event has no registrations yet', async () => {
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    mockReads({ events: [EVENT] })
    expect(await (await handler.fetch(new Request(PAGE))).text()).toContain('20 spots left')
  })

  it('serves the plain app, uncached, when Supabase is unreachable or unset', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    )
    const res = await handler.fetch(new Request(PAGE))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe(SHELL)

    vi.stubEnv('VITE_SUPABASE_URL', '')
    const unset = await handler.fetch(new Request(PAGE))
    expect(await unset.text()).toBe(SHELL)
  })

  it('serves the app, kept out of search results, for an unknown or malformed id', async () => {
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    const fetchMock = mockReads({ events: [] })
    const bad = await handler.fetch(
      new Request('https://padelobsters.nl/api/event-preview?id=nope'),
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await bad.text()).toContain('<meta name="robots" content="noindex" />')

    const missing = await handler.fetch(new Request(PAGE))
    const html = await missing.text()
    expect(html).toContain('<meta property="og:title" content="Padel Lobsters">')
    expect(html).toContain('<div id="root"></div>')
    expect(missing.headers.get('cache-control')).toContain('s-maxage=300')
  })

  it('serves the plain app when the shell has no empty root to draw into', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubEnv()
    const odd = SHELL.replace('<div id="root"></div>', '<div id="root">x</div>')
    loadAppShell.mockResolvedValue(odd)
    mockReads({ events: [EVENT] })
    const res = await handler.fetch(new Request(PAGE))
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe(odd)
  })

  it("still serves the event's tags, with no card and uncached, when the card bundle is missing", async () => {
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    bundleMissing.mockReturnValueOnce(true)
    mockReads({ events: [EVENT] })
    const res = await handler.fetch(new Request(PAGE))
    const html = await res.text()
    // Not cached: another instance may have the bundle.
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(html).toContain('<title>Sunday $&#38; mix · Padel Lobsters</title>')
    expect(html).toContain('"@type":"SportsEvent"')
    expect(html).toContain('<div id="root"><div id="site-ssr"></div></div>')
  })

  it('serves the plain app, uncached, when the page fails to render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubEnv()
    loadAppShell.mockResolvedValue(SHELL)
    jsonLdFails.mockReturnValueOnce(true)
    mockReads({ events: [EVENT] })
    const res = await handler.fetch(new Request(PAGE))
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe(SHELL)
  })

  it('answers 503, uncached, when the app shell is missing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    stubEnv()
    loadAppShell.mockResolvedValue(null)
    mockReads({ events: [EVENT] })
    const res = await handler.fetch(new Request(PAGE))
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
