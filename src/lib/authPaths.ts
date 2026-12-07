// ============================================================================
//  authPaths.js — single source of truth for public vs protected routes
// ============================================================================
//
//  Rule: default-deny. If a path is NOT in PUBLIC_PATHS, VerificationGate
//  shows the sign-in form to guests. Forgetting to allowlist a public path is
//  a loud failure (unexpected sign-in form, caught in testing). Forgetting to
//  list a protected path is a quiet failure (still locked). We pick loud
//  over quiet deliberately.
// ============================================================================

import { DESIGN_GALLERY_ENABLED, DESIGN_GALLERY_PATH } from './designGallery'

/**
 * URL path prefixes that a logged-out visitor (role === 'guest') can browse.
 *
 * Match rule: a path is public if it equals or starts-with any prefix listed
 * here (boundaries enforced — '/auth/confirm/x' matches '/auth/confirm').
 *
 * Backend enforcement of "guest can read" lives in the public_* views in
 * Supabase. Components rendering under a public path read from those views
 * when role is 'guest'.
 */
export const PUBLIC_PATHS = Object.freeze([
  '/', // root redirect
  '/auth/confirm', // magic-link landing — must be reachable without a session
  ...(DESIGN_GALLERY_ENABLED ? [DESIGN_GALLERY_PATH] : []),
])

/**
 * Exact public routes inside otherwise-protected sections. A prefix can't
 * express these: `/events` as a prefix would open every event tab.
 * `/events/:id/join` stays protected so the gate asks a guest to sign up.
 */
const PUBLIC_PATTERNS: readonly RegExp[] = Object.freeze([
  /^\/events\/?$/, // upcoming events list
  /^\/events\/[^/]+\/?$/, // event index (redirects to info)
  /^\/events\/[^/]+\/info\/?$/, // event details, no player names
])

/**
 * URL path prefixes that require authentication. Documentation only — the
 * runtime enforcement is default-deny in isPublicPath().
 */
export const PROTECTED_PATHS = Object.freeze([
  '/home', // members' Home; a guest goes to the site, or signs in here (guestHome.ts)
  '/events', // event tabs; the list and an event's info page are PUBLIC_PATTERNS
  '/community', // roster + per-player profile
  '/merch', // merch orders + raffle
  '/account', // profile + admin (was /settings)
  '/settings', // redirects to /account — kept here so the redirect itself is accessible
  '/history', // historical tournaments
  '/league', // Lobster League
  '/transfer', // accept-spot-transfer deep link
])

const matchesPrefix = (pathname: string, prefix: string): boolean => {
  if (pathname === prefix) return true
  if (prefix === '/') return false // '/' only matches the root literal
  return pathname.startsWith(prefix + '/')
}

/**
 * Returns true if a logged-out visitor is allowed to view this URL path.
 * Default-deny — anything not allowlisted is treated as protected.
 */
export function isPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return (
    PUBLIC_PATHS.some((p) => matchesPrefix(pathname, p)) ||
    PUBLIC_PATTERNS.some((re) => re.test(pathname))
  )
}
