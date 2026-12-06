import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ABOUT, ABOUT_READY, FAQ, HOME, HOW_IT_WORKS } from './copy.js'
import { renderDocument, type PageHead } from './document.js'
import { groupLinkScript, memberRedirectScript } from './headScripts.js'
import { SiteLayout } from './SiteLayout.js'
import { HomePage } from './HomePage.js'
import { HowItWorksPage } from './HowItWorksPage.js'
import { FaqPage } from './FaqPage.js'
import { AboutPage } from './AboutPage.js'
import { organizationJsonLd } from './organizationJsonLd.js'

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
      jsonLd: organizationJsonLd(),
    },
    content: <HomePage />,
  },
  {
    file: 'how-it-works/index.html',
    head: {
      title: HOW_IT_WORKS.title,
      description: HOW_IT_WORKS.description,
      path: '/how-it-works',
    },
    content: <HowItWorksPage />,
  },
  {
    file: 'faq/index.html',
    head: { title: FAQ.title, description: FAQ.description, path: '/faq' },
    content: <FaqPage />,
  },
  ...(ABOUT_READY
    ? [
        {
          file: 'about/index.html',
          head: { title: ABOUT.title, description: ABOUT.description, path: '/about' },
          content: <AboutPage />,
        },
      ]
    : []),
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
