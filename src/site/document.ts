import { SITE_IMAGE_PATH, SITE_NAME, SITE_URL } from '../../siteMeta.js'
import { ANALYTICS_SRC, analyticsScript } from './headScripts.js'

export interface PageHead {
  /** Page title without the site name; omit on Home. */
  title?: string
  description: string
  /** Path on padelobsters.nl, e.g. `/how-it-works`. */
  path: string
  /** Runs first in `<head>`, before the stylesheet. */
  earlyScript?: string
  jsonLd?: object
}

export interface PageScripts {
  /** Inline script at the end of `<body>`. */
  bodyScript?: string
}

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// `</script>` inside JSON would end the tag early.
const safeJson = (value: object): string => JSON.stringify(value).replace(/</g, '\\u003c')

export function renderDocument({
  head,
  body,
  stylesheets,
  bodyScript,
}: {
  head: PageHead
  body: string
  stylesheets: readonly string[]
} & PageScripts): string {
  const title = head.title ? `${head.title} · ${SITE_NAME}` : SITE_NAME
  const url = `${SITE_URL}${head.path}`
  const meta = (attr: 'name' | 'property', key: string, value: string) =>
    `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    head.earlyScript ? `<script>${head.earlyScript}</script>` : '',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', head.description),
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    '<link rel="icon" type="image/png" href="/favicon-64.png" />',
    '<meta name="theme-color" content="#2E7D8C" />',
    meta('property', 'og:site_name', SITE_NAME),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', head.title ?? SITE_NAME),
    meta('property', 'og:description', head.description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', `${SITE_URL}${SITE_IMAGE_PATH}`),
    meta('name', 'twitter:card', 'summary'),
    ...stylesheets.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}" />`),
    head.jsonLd ? `<script type="application/ld+json">${safeJson(head.jsonLd)}</script>` : '',
    `<script>${analyticsScript()}</script>`,
    `<script defer src="${ANALYTICS_SRC}"></script>`,
    '</head>',
    `<body>${body}${bodyScript ? `<script>${bodyScript}</script>` : ''}</body>`,
    '</html>',
  ]
    .filter(Boolean)
    .join('\n')
}
