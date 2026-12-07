import { expect, it } from 'vitest'
import type { PublicEvent } from '../features/events/public/publicEventHelpers'
import { renderStaticPages } from './entryServer'
import { renderSitemap, SITE_PATHS } from './sitemap'

const NOW = new Date('2026-12-07T12:00:00')
const event = ({ id, date }: { id: string; date: string }) => ({ id, date }) as PublicEvent

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc)

it('lists every built page and the calendar', () => {
  const built = renderStaticPages({ stylesheets: [] }).map(
    ({ file }) => `/${file.replace(/\/?index\.html$/, '')}`,
  )
  expect([...SITE_PATHS].sort()).toEqual([...built, '/calendar'].sort())
})

it('lists the site pages, then events from the last 12 months and upcoming, newest first', () => {
  const xml = renderSitemap({
    events: [
      event({ id: 'old', date: '2025-12-06' }),
      event({ id: 'edge', date: '2025-12-07' }),
      event({ id: 'next', date: '2027-01-10' }),
      event({ id: 'recent', date: '2026-11-29' }),
      event({ id: 'undated', date: '' }),
    ],
    now: NOW,
  })
  expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns=')).toBe(true)
  expect(locs(xml)).toEqual([
    ...SITE_PATHS.map((path) => `https://padelobsters.nl${path}`),
    'https://padelobsters.nl/events/next/info',
    'https://padelobsters.nl/events/recent/info',
    'https://padelobsters.nl/events/edge/info',
    'https://padelobsters.nl/events/undated/info',
  ])
})
