import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

interface Rewrite {
  source: string
  destination: string
  has?: unknown
  missing?: unknown
}

const { rewrites, redirects, functions } = JSON.parse(
  readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
) as {
  rewrites: Rewrite[]
  redirects: { source: string; destination: string; permanent?: boolean }[]
  functions: Record<string, { includeFiles?: string }>
}

// The sources as regular expressions, in vercel.json's order (CONTRACTS C-1).
// Kept by hand: a new source needs its pattern here.
const PATTERNS: Record<string, RegExp> = {
  '/events/:id/:tab(info)?': /^\/events\/[^/]+(\/info)?$/,
  '/calendar': /^\/calendar$/,
  '/sitemap.xml': /^\/sitemap\.xml$/,
  '/((?!api/).*)': /^\/((?!api\/).*)$/,
}

const destinationFor = (path: string): string | undefined =>
  rewrites.find((r) => PATTERNS[r.source].test(path))?.destination.split('?')[0]

describe('vercel.json routes', () => {
  it('has a pattern here for every source', () => {
    expect(rewrites.map((r) => r.source)).toEqual(Object.keys(PATTERNS))
  })

  it('serves the event page to every visitor, not only to crawlers (D-3)', () => {
    const [event] = rewrites
    expect(event.destination).toBe('/api/event-preview?id=:id&tab=:tab')
    expect(event.has).toBeUndefined()
    expect(event.missing).toBeUndefined()
  })

  it.each(['/events/abc', '/events/abc/info'])('sends %s to the event page', (path) => {
    expect(destinationFor(path)).toBe('/api/event-preview')
  })

  it('sends /calendar to the site function', () => {
    expect(rewrites[1].destination).toBe('/api/site?page=calendar')
    expect(destinationFor('/calendar')).toBe('/api/site')
  })

  it('sends /sitemap.xml to the site function', () => {
    expect(rewrites[2].destination).toBe('/api/site?page=sitemap')
    expect(destinationFor('/sitemap.xml')).toBe('/api/site')
  })

  // A source matches its path exactly, so `/calendar/` would reach the app,
  // which has no such page and shows sign-in.
  it('redirects /calendar/ to /calendar', () => {
    expect(redirects).toEqual([{ source: '/calendar/', destination: '/calendar', permanent: true }])
    expect(destinationFor('/calendar/')).toBe('/app.html')
  })

  it.each(['/home', '/events', '/events/abc/schedule', '/events/abc/join', '/account'])(
    'sends the app path %s to the app shell',
    (path) => {
      expect(destinationFor(path)).toBe('/app.html')
    },
  )

  it('leaves /api paths to the functions', () => {
    expect(destinationFor('/api/event-image')).toBeUndefined()
  })

  it('ships the app shell and the event page bundle with the event page function', () => {
    expect(functions['api/event-preview.ts'].includeFiles).toBe(
      '{dist/app.html,dist-fn/eventPage.cjs}',
    )
  })

  it('ships the site pages bundle and the stylesheet list with the site function', () => {
    expect(functions['api/site.ts'].includeFiles).toBe('dist-fn/site.{cjs,json}')
  })
})

// Vercel deploys every file in api/ not under an `_` folder as a function, so
// tests and helpers must stay in api/_tests and api/_lib.
it('keeps only function entry points at the top of api/', () => {
  const entries = readdirSync(new URL('..', import.meta.url)).filter((f) => !f.startsWith('_'))
  expect(entries.sort()).toEqual(['event-image.tsx', 'event-preview.ts', 'site.ts'])
})

// Vercel runs functions as plain Node ES modules, which need file extensions on
// relative imports. Without them a function builds but fails on its first call.
it('gives every relative import in the functions a file extension', () => {
  const files = ['.', '_lib'].flatMap((dir) =>
    readdirSync(new URL(`../${dir}/`, import.meta.url))
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => new URL(`../${dir}/${f}`, import.meta.url)),
  )
  const bare = files.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/from '(\.{1,2}\/[^']+)'/g)]
      .map((m) => m[1])
      .filter((spec) => !/\.(js|json)$/.test(spec)),
  )
  expect(bare).toEqual([])
})
