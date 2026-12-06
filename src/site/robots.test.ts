import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const disallowed = new Set(
  [...read('../../public/robots.txt').matchAll(/^Disallow: (\S+)$/gm)].map(([, p]) => p),
)
// Pages that are public on purpose: Home and the events list and event pages.
const PUBLIC_APP_PATHS = new Set(['/', '/events'])

it('keeps crawlers off every app-only page in the router', () => {
  const topLevel = new Set([...read('../App.tsx').matchAll(/path="(\/[^/"]*)/g)].map(([, p]) => p))
  expect(topLevel.size).toBeGreaterThan(10)
  const missing = [...topLevel].filter((p) => !PUBLIC_APP_PATHS.has(p) && !disallowed.has(p))
  expect(missing).toEqual([])
})
