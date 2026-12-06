import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { HOME } from './copy.js'
import { renderDocument, type PageHead } from './document.js'
import { groupLinkScript, memberRedirectScript } from './headScripts.js'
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
    head: {
      title: HOME.title,
      description: HOME.description,
      path: '/',
      earlyScript: memberRedirectScript(),
    },
    content: <HomePage />,
  },
]

/** The site pages built at deploy time (DESIGN § How a request is served). */
export function renderStaticPages({
  stylesheets,
}: {
  stylesheets: readonly string[]
}): StaticPage[] {
  const bodyScript = groupLinkScript({
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  })
  return PAGES.map(({ file, head, content }) => ({
    file,
    html: renderDocument({
      head,
      stylesheets,
      bodyScript,
      body: renderToStaticMarkup(<SiteLayout>{content}</SiteLayout>),
    }),
  }))
}
