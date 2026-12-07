import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { renderEventPage } from '../../src/site/EventPage.js'

type RenderEventPage = typeof renderEventPage

const requireFile = createRequire(import.meta.url)

let cached: RenderEventPage | null | undefined

/**
 * The event page's components, built into `dist-fn/eventPage.cjs` by
 * `scripts/build-function-pages.mjs` and shipped with the function
 * (`includeFiles` in vercel.json). The function can't import them from `src/`:
 * Vercel's file tracer finds `x.ts` behind `./x.js` but never `x.tsx`, and a
 * file it misses isn't deployed. Null when the bundle is missing or broken;
 * tried once per instance, since the file can't change under it.
 */
export function loadEventPageRenderer(): RenderEventPage | null {
  if (cached !== undefined) return cached
  try {
    const bundle = requireFile(join(process.cwd(), 'dist-fn', 'eventPage.cjs')) as {
      renderEventPage?: RenderEventPage
    }
    if (typeof bundle.renderEventPage !== 'function') throw new Error('no renderEventPage')
    cached = bundle.renderEventPage
  } catch (error) {
    console.error('event-preview: no event page bundle', error)
    cached = null
  }
  return cached
}
