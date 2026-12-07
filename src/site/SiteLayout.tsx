import type { ReactNode } from 'react'
import { CONTACT_EMAIL, INSTAGRAM_URL, SITE_NAME } from '../../siteMeta.js'
import { APP_SIGN_IN } from '../lib/guestHome.js'
import { ABOUT_READY, CONTACT_LEAD } from './copy.js'
import { EVENTS_PATH } from './pageParts.js'

const NAV = [
  { href: '/', label: 'Home' },
  { href: EVENTS_PATH, label: 'Events' },
  { href: '/how-it-works', label: 'How it works' },
  ...(ABOUT_READY ? [{ href: '/about', label: 'About us' }] : []),
]

/** Header and footer for the public site pages. Props only: it is rendered on the server. */
export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-lob-cream text-lob-dark flex flex-col">
      <header className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-w-3xl w-full mx-auto">
        <a href="/" className="flex items-center gap-2 font-bold">
          <img src="/logo-256.webp" alt="" width="40" height="40" className="rounded-full" />
          {SITE_NAME}
        </a>
        <nav
          aria-label="Site"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold"
        >
          {NAV.map(({ href, label }) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
          <a href={APP_SIGN_IN} className="text-lob-teal">
            Sign in
          </a>
        </nav>
      </header>
      <main className="flex-1 px-4 py-8 max-w-3xl w-full mx-auto">{children}</main>
      <footer className="px-4 py-6 max-w-3xl w-full mx-auto caption">
        {CONTACT_LEAD}{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
          {CONTACT_EMAIL}
        </a>
        {' · '}
        <a href="/faq" className="underline">
          FAQ
        </a>
        {' · '}
        <a href={INSTAGRAM_URL} className="underline">
          Instagram
        </a>
      </footer>
    </div>
  )
}
