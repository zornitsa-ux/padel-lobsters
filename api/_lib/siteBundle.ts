import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type {
  renderCalendarPage,
  renderNextEvent,
  renderPhotoWall,
} from '../../src/site/serverPages.js'

export interface SitePages {
  renderCalendarPage: typeof renderCalendarPage
  renderNextEvent: typeof renderNextEvent
  renderPhotoWall: typeof renderPhotoWall
  /** The app's stylesheet URLs, which site pages share (CONTRACTS C-3). */
  stylesheets: string[]
}

const requireFile = createRequire(import.meta.url)
const built = ({ file }: { file: string }): string => join(process.cwd(), 'dist-fn', file)

let cached: SitePages | null | undefined

/**
 * The site pages' components (`dist-fn/site.cjs`, from
 * `scripts/build-function-pages.mjs`) and the stylesheet list
 * (`dist-fn/site.json`, from `scripts/build-site.mjs`), shipped with the
 * function (`includeFiles` in vercel.json); see `eventPageBundle.ts` for why
 * the components aren't imported. Null when either is missing or broken; tried
 * once per instance.
 */
export function loadSitePages(): SitePages | null {
  if (cached !== undefined) return cached
  try {
    const bundle = requireFile(built({ file: 'site.cjs' })) as Partial<SitePages>
    const { stylesheets } = JSON.parse(readFileSync(built({ file: 'site.json' }), 'utf8')) as {
      stylesheets?: unknown
    }
    const { renderCalendarPage, renderNextEvent, renderPhotoWall } = bundle
    if (
      typeof renderCalendarPage !== 'function' ||
      typeof renderNextEvent !== 'function' ||
      typeof renderPhotoWall !== 'function'
    ) {
      throw new Error('no page renderers')
    }
    if (!Array.isArray(stylesheets) || !stylesheets.length) throw new Error('no stylesheets')
    cached = { renderCalendarPage, renderNextEvent, renderPhotoWall, stylesheets }
  } catch (error) {
    console.error('site: no site pages bundle', error)
    cached = null
  }
  return cached
}
