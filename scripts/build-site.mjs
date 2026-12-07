// Runs after both Vite builds (see `npm run build`). Moves the app shell to
// dist/app.html so `/` can be a real page, then writes the site pages and, for
// the pages `api/site` builds, the stylesheet list (CONTRACTS C-3).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = new URL('../dist/', import.meta.url)
const shell = readFileSync(new URL('index.html', dist), 'utf8')

const stylesheets = [...shell.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)]
  .map(([tag]) => tag.match(/\bhref="([^"]+)"/)?.[1])
  .filter(Boolean)
if (!stylesheets.length) throw new Error('build-site: no stylesheet in the app shell')

renameSync(new URL('index.html', dist), new URL('app.html', dist))

const siteAssets = fileURLToPath(new URL('../dist-fn/site.json', import.meta.url))
mkdirSync(dirname(siteAssets), { recursive: true })
writeFileSync(siteAssets, JSON.stringify({ stylesheets }))

const { renderStaticPages } = await import(new URL('../dist-ssr/entryServer.js', import.meta.url))
for (const { file, html } of renderStaticPages({ stylesheets })) {
  const path = fileURLToPath(new URL(file, dist))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, html)
}
