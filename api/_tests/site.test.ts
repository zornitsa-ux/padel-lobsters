import { afterEach, describe, expect, it, vi } from 'vitest'

// The function loads the pages from a bundle built at deploy time
// (scripts/build-function-pages.mjs); here it gets the same code from src/.
const bundleMissing = vi.fn(() => false)
vi.mock('../_lib/siteBundle.js', async () => {
  const { renderCalendarPage, renderNextEvent } = await import('../../src/site/CalendarPage')
  const site = { renderCalendarPage, renderNextEvent, stylesheets: ['/assets/index-abc.css'] }
  return { loadSitePages: () => (bundleMissing() ? null : site) }
})

const { default: handler } = await import('../site')

const UPCOMING_ID = '00000000-0000-4000-b000-000000000101'
const PAST_ID = '00000000-0000-4000-b000-000000000102'

const EVENT = {
  id: UPCOMING_ID,
  name: 'Sunday <mix>',
  date: '2099-11-15',
  time: '10:00',
  duration: 90,
  location: 'Club',
  format: 'lobster_matching',
  status: 'upcoming',
  notes: '',
  max_players: 20,
  total_price: 200,
  entry_mode: 'individual',
}
const LATER = {
  ...EVENT,
  id: '00000000-0000-4000-b000-000000000103',
  name: 'Later',
  date: '2099-12-01',
}
const PAST = { ...EVENT, id: PAST_ID, name: 'Spring open', date: '2020-04-19', status: 'completed' }
const COUNTS = [
  { tournament_id: UPCOMING_ID, registered_count: 17 },
  { tournament_id: PAST_ID, registered_count: 24 },
]

const mockReads = ({ events, counts = COUNTS }: { events: unknown[]; counts?: unknown[] }) => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon')
  const fetchMock = vi.fn(async (url: string) =>
    Response.json(url.includes('/tournaments?') ? events : counts),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const get = (page: string) =>
  handler.fetch(new Request(`https://padelobsters.nl/api/site?page=${page}`))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('calendar', () => {
  it('lists upcoming events, then past ones, each linking to its page', async () => {
    const fetchMock = mockReads({ events: [LATER, EVENT, PAST] })

    const res = await get('calendar')
    const html = await res.text()

    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    expect(html).toContain('<link rel="canonical" href="https://padelobsters.nl/calendar" />')
    expect(html).toContain('<link rel="stylesheet" href="/assets/index-abc.css" />')
    expect(html.match(/<h1/g)).toHaveLength(1)
    // The site page, not the app.
    expect(html).not.toContain('type="module"')

    const [upcoming, past] = html.split('Past events')
    expect(upcoming).toContain(`href="/events/${UPCOMING_ID}/info"`)
    expect(upcoming).toContain('Sunday &lt;mix&gt;')
    expect(upcoming).toContain('3 spots left')
    expect(upcoming.indexOf('Sunday')).toBeLessThan(upcoming.indexOf('Later'))
    expect(past).toContain(`href="/events/${PAST_ID}/info"`)
    expect(past).toContain('24 players')
    expect(past).toContain('2020')
    expect(past).not.toContain('spots left')

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://db.example/rest/v1/tournaments?select=id,name,date,time,duration,location,format,status,notes,max_players,total_price,entry_mode&order=date.desc&limit=100',
      'https://db.example/rest/v1/public_tournament_registration_counts?select=tournament_id,registered_count',
    ])
  })

  it('says so when nothing is coming up', async () => {
    mockReads({ events: [PAST] })
    const html = await (await get('calendar')).text()
    expect(html).toContain('No upcoming events right now')
    expect(html).toContain('Spring open')
  })

  it('shows no spots or price once sign-ups have closed', async () => {
    const soon = new Date(Date.now() + 3 * 3_600_000)
    const date = soon.toLocaleDateString('sv-SE')
    const time = soon.toLocaleTimeString('sv-SE').slice(0, 5)
    mockReads({ events: [{ ...EVENT, date, time }] })
    const html = await (await get('calendar')).text()
    expect(html).toContain('Sign-ups closed')
    expect(html).not.toMatch(/\d+ spots left/)
  })

  it('leaves out a row it cannot read and keeps the rest', async () => {
    mockReads({ events: [EVENT, { id: 7 }], counts: [...COUNTS, { tournament_id: null }] })
    const html = await (await get('calendar')).text()
    expect(html).toContain('3 spots left')
  })

  it('shows a failed read without caching it', async () => {
    mockReads({ events: [] })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 500 })),
    )
    const res = await get('calendar')
    const html = await res.text()
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(html).toContain('couldn’t load the events')
    expect(html).not.toContain('No upcoming events right now')
  })

  it("sends the visitor to the app's events list when the bundle is missing", async () => {
    mockReads({ events: [EVENT] })
    bundleMissing.mockReturnValueOnce(true)
    const res = await get('calendar')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('https://padelobsters.nl/events')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe("Home's next event", () => {
  it('is the soonest upcoming event, as a block without a page around it', async () => {
    mockReads({ events: [LATER, EVENT, PAST] })
    const res = await get('next-event')
    const html = await res.text()
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    expect(html).toMatch(/^<section/)
    expect(html).toContain('Next event')
    expect(html).toContain(`href="/events/${UPCOMING_ID}/info"`)
    expect(html).not.toContain('Later')
  })

  it('is empty when nothing is coming up', async () => {
    mockReads({ events: [PAST] })
    const res = await get('next-event')
    expect(await res.text()).toBe('')
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
  })

  it('is empty and uncached when the read fails', async () => {
    mockReads({ events: [] })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const res = await get('next-event')
    expect(await res.text()).toBe('')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe('sitemap', () => {
  it('lists the site pages and the recent and upcoming event pages as XML', async () => {
    mockReads({ events: [LATER, EVENT, PAST] })
    const res = await get('sitemap')
    const xml = await res.text()
    expect(res.headers.get('content-type')).toContain('application/xml')
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    expect(xml).toContain('<loc>https://padelobsters.nl/calendar</loc>')
    expect(xml).toContain(`<loc>https://padelobsters.nl/events/${UPCOMING_ID}/info</loc>`)
    expect(xml).not.toContain(PAST_ID)
  })

  it('does not load the pages bundle', async () => {
    mockReads({ events: [EVENT] })
    bundleMissing.mockClear()
    expect((await get('sitemap')).status).toBe(200)
    expect(bundleMissing).not.toHaveBeenCalled()
  })

  it('answers 503, uncached, when the read fails', async () => {
    mockReads({ events: [] })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const res = await get('sitemap')
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

it('answers 404 for a page it does not build', async () => {
  expect((await get('nope')).status).toBe(404)
  expect((await get('constructor')).status).toBe(404)
})
