import { existsSync } from 'node:fs'
import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import { SITE_DESCRIPTION, SITE_IMAGE_PATH, SITE_NAME, SITE_URL } from './siteMeta.js'

// Opt-in bundle treemap. `npm run build:analyze` sets ANALYZE=true, which
// emits dist/stats.html (gzip + brotli sizes) and opens it. Off by default
// so normal/CI builds don't pay for it or leak the report into dist.
const analyze = process.env.ANALYZE === 'true'

const meta = (attr, key, content) => ({ tag: 'meta', attrs: { [attr]: key, content } })

// Site-wide link preview tags. api/event-preview swaps them for the event's own.
const siteMetaTags = () => ({
  name: 'site-meta-tags',
  transformIndexHtml: () => [
    meta('name', 'description', SITE_DESCRIPTION),
    meta('property', 'og:site_name', SITE_NAME),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', SITE_NAME),
    meta('property', 'og:description', SITE_DESCRIPTION),
    meta('property', 'og:url', SITE_URL),
    meta('property', 'og:image', `${SITE_URL}${SITE_IMAGE_PATH}`),
    meta('name', 'twitter:card', 'summary'),
  ],
})

// Start the DNS + TLS handshake to Supabase during HTML parse. Without this it
// only begins once the entry chunk has downloaded and executed, serialising
// ~70ms of connection setup ahead of the first query. Skipped when the URL is
// unset (a worktree or fresh clone with no env file), so a local build still runs.
const supabasePreconnect = () => {
  let url
  return {
    name: 'supabase-preconnect',
    configResolved: (config) => {
      url = config.env.VITE_SUPABASE_URL
      if (url || config.command !== 'build') return
      // CI and Vercel always set it; a deploy without it would build green and break at runtime.
      if (process.env.CI || process.env.VERCEL) throw new Error('VITE_SUPABASE_URL is not set')
      config.logger.warn('VITE_SUPABASE_URL is not set: building anyway, but the app will not run.')
    },
    transformIndexHtml: () =>
      url
        ? [
            {
              tag: 'link',
              attrs: { rel: 'preconnect', href: url, crossorigin: true },
              injectTo: 'head',
            },
            { tag: 'link', attrs: { rel: 'dns-prefetch', href: url }, injectTo: 'head' },
          ]
        : [],
  }
}

// `vite preview` mirrors vercel.json: real files (the site pages) first, then
// the app shell, which the build moves to dist/app.html.
const appShellFallback = () => ({
  name: 'app-shell-fallback',
  configurePreviewServer: (server) => {
    const outDir = server.config.build.outDir
    server.middlewares.use((req, _res, next) => {
      const [path, query = ''] = (req.url ?? '/').split('?')
      const suffix = query && `?${query}`
      const isPage = path !== '/' && existsSync(`${outDir}${path}/index.html`)
      const isFile = /\.[a-z0-9]+$/i.test(path) || path === '/'
      if (isPage) req.url = `${path.replace(/\/$/, '')}/index.html${suffix}`
      else if (!path.startsWith('/api/') && !isFile && existsSync(`${outDir}/app.html`))
        req.url = `/app.html${suffix}`
      next()
    })
  },
})

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    react(),
    appShellFallback(),
    supabasePreconnect(),
    siteMetaTags(),
    analyze &&
      visualizer({
        filename: 'dist/stats.html',
        template: 'treemap',
        gzipSize: true,
        brotliSize: true,
        open: true,
      }),
  ],
  // Pin the dev host and port. Auth + Supabase config.toml are tied to
  // http://127.0.0.1:5173 (site_url, redirect allow-list, and the
  // magic-link email template).
  //
  // host: '127.0.0.1' — Vite's default 'localhost' can resolve to IPv6
  //   ::1 only on some macOS configurations, leaving 127.0.0.1 unreachable
  //   even though it seems like it should work. Pin the IPv4 loopback so
  //   the URL in the email actually points at this dev server.
  // strictPort: true — fail loudly if 5173 is already taken rather than
  //   drift to 5174 and silently break confirmation links.
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: isSsrBuild
    ? {}
    : {
        rollupOptions: {
          output: {
            // Split the slow-moving libraries into their own vendor chunk so app
            // code changes don't bust their long-term cache. React + router are
            // needed for first paint; supabase/query are still entry-critical
            // (AppContext boots data on mount) so they ride along here too.
            manualChunks: {
              'react-vendor': ['react', 'react-dom', 'react-router-dom'],
              'data-vendor': ['@supabase/supabase-js', '@tanstack/react-query'],
            },
          },
        },
      },
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.{js,jsx,ts,tsx}',
      'api/**/*.test.{ts,tsx}',
      'scripts/prod-rehearsal/*.test.ts',
      'scripts/release/*.test.ts',
    ],
  },
}))
