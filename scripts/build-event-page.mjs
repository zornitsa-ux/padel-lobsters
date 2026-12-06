// Bundles the event page's components into one file for `api/event-preview`
// (see `npm run build`). Vercel's file tracer follows `./x.js` to `x.ts` but
// never to `x.tsx`, so the function can't import the components itself: it
// loads this bundle, shipped with it through `includeFiles` in vercel.json.
// CommonJS, so React's server build keeps its own `require` calls.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const outfile = fileURLToPath(new URL('../dist-fn/eventPage.cjs', import.meta.url))

await build({
  entryPoints: [fileURLToPath(new URL('../src/site/EventPage.tsx', import.meta.url))],
  outfile,
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'cjs',
  target: 'node20',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
})

// The function loads this file only when deployed, so a bundle that can't be
// loaded fails the build here, not an event page later.
const { renderEventPage } = createRequire(import.meta.url)(outfile)
if (typeof renderEventPage !== 'function') {
  throw new Error('build-event-page: the bundle has no renderEventPage')
}
