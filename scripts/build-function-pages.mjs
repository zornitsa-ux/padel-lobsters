// Bundles the components the functions draw into one file each (see
// `npm run build`): the event page for `api/event-preview`, the site's pages and
// blocks for `api/site`. Vercel's file tracer follows `./x.js` to `x.ts` but never to
// `x.tsx`, so a function can't import components itself: it loads its bundle,
// shipped with it through `includeFiles` in vercel.json.
// CommonJS, so React's server build keeps its own `require` calls.
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const path = ({ file }) => fileURLToPath(new URL(file, import.meta.url))

const BUNDLES = [
  {
    entry: '../src/site/EventPage.tsx',
    outfile: '../dist-fn/eventPage.cjs',
    exports: ['renderEventPage'],
  },
  {
    entry: '../src/site/serverPages.ts',
    outfile: '../dist-fn/site.cjs',
    exports: ['renderCalendarPage', 'renderNextEvent', 'renderPhotoWall'],
  },
]

for (const { entry, outfile, exports } of BUNDLES) {
  await build({
    entryPoints: [path({ file: entry })],
    outfile: path({ file: outfile }),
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

  // A function loads its bundle only when deployed, so one that can't be
  // loaded fails the build here, not a page later.
  const bundle = createRequire(import.meta.url)(path({ file: outfile }))
  for (const name of exports) {
    if (typeof bundle[name] !== 'function') {
      throw new Error(`build-function-pages: ${outfile} has no ${name}`)
    }
  }
}
