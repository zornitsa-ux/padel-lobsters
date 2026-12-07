import { isPublicPath } from '../../lib/authPaths'
import { guestHomeGoesToSite } from '../../lib/guestHome'

const JOIN_PATH = /^\/events\/[^/]+\/join\/?$/

// The signed-out pages before signup: the public pages (authPaths) and the join gate. /auth/*
// carries tokens, so it never counts.
const isFunnelPath = (path: string) =>
  !path.startsWith('/auth/') && (isPublicPath(path) || JOIN_PATH.test(path))

// `/home` counts when it shows a guest the sign-in card, not on their way to the site.
const isSignInView = ({ pathname, search, hash }: URL) =>
  pathname.replace(/\/$/, '') === '/home' && !guestHomeGoesToSite({ pathname, search, hash })

/**
 * G5b: the URL to send for a signed-out page view, or null to send nothing. Only funnel pages
 * count, as origin + path: the query and hash can carry `?email=` or tokens.
 */
export function funnelPageView({ url }: { url: string }): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const path = parsed.pathname.replace(/(.)\/$/, '$1')
  return isFunnelPath(path) || isSignInView(parsed) ? parsed.origin + path : null
}
