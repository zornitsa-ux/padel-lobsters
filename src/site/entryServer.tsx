import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SITE_DESCRIPTION } from '../../siteMeta.js'
import { renderDocument, type PageHead } from './document.js'
import { memberRedirectScript } from './headScripts.js'
import { SiteLayout } from './SiteLayout.js'
import { HomePage } from './HomePage.js'

export interface StaticPage {
  /** Output file inside `dist/`. */
  file: string
  html: string
}

interface PageDef {
  file: string
  head: PageHead
  content: ReactElement
}

const PAGES: readonly PageDef[] = [
  {
    file: 'index.html',
    head: { description: SITE_DESCRIPTION, path: '/', earlyScript: memberRedirectScript() },
    content: <HomePage />,
  },
]

/** The site pages built at deploy time (DESIGN § How a request is served). */
export function renderStaticPages({
  stylesheets,
}: {
  stylesheets: readonly string[]
}): StaticPage[] {
  return PAGES.map(({ file, head, content }) => ({
    file,
    html: renderDocument({
      head,
      stylesheets,
      body: renderToStaticMarkup(<SiteLayout>{content}</SiteLayout>),
    }),
  }))
}
