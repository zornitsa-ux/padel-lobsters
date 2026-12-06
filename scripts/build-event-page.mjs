// Bundles the event page's components into one file for `api/event-preview`
// (see `npm run build`). Vercel's file tracer follows `./x.js` to `x.ts` but
// never to `x.tsx`, so the function can't import the components itself: it
// loads this bundle, shipped with it through `includeFiles` in vercel.json.
// CommonJS, so React's server build keeps its own `require` calls.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

await build({
  entryPoints: [fileURLToPath(new URL('../src/site/EventPage.tsx', import.meta.url))],
  outfile: fileURLToPath(new URL('../dist-fn/eventPage.cjs', import.meta.url)),
  bundle: true,
  platform: 'node',
  mainFields: ['module', 'main'],
  format: 'cjs',
  target: 'node22',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
})
