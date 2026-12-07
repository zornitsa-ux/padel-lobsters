import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const disallowed = new Set(
  [...read('../../public/robots.txt').matchAll(/^Disallow: (\S+)$/gm)].map(([, p]) => p),
)
// Pages that are public on purpose: Home and the events list and event pages.
const PUBLIC_APP_PATHS = new Set(['/', '/events'])

const allowed = new Set(
  [...read('../../public/robots.txt').matchAll(/^Allow: (\S+)$/gm)].map(([, p]) => p),
)

// Preview bots read robots.txt before fetching og:image.
it('lets crawlers fetch the event preview image and event pages', () => {
  expect(allowed.has('/api/event-image')).toBe(true)
  expect(allowed.has('/events/*/info')).toBe(true)
})

it('lists Allow rules before Disallow rules, for crawlers that take the first match', () => {
  const rules = [...read('../../public/robots.txt').matchAll(/^(Allow|Disallow):/gm)].map(
    ([, r]) => r,
  )
  expect(rules.lastIndexOf('Allow')).toBeLessThan(rules.indexOf('Disallow'))
})

it('keeps crawlers off every app-only page in the router', () => {
  const topLevel = new Set([...read('../App.tsx').matchAll(/path="(\/[^/"]*)/g)].map(([, p]) => p))
  expect(topLevel.size).toBeGreaterThan(10)
  const missing = [...topLevel].filter((p) => !PUBLIC_APP_PATHS.has(p) && !disallowed.has(p))
  expect(missing).toEqual([])
})

it('points crawlers at the sitemap', () => {
  expect(read('../../public/robots.txt')).toMatch(
    /^Sitemap: https:\/\/padelobsters\.nl\/sitemap\.xml$/m,
  )
})
