import { isPublicPath } from '../../lib/authPaths'

const JOIN_PATH = /^\/events\/[^/]+\/join\/?$/

// The signed-out pages before signup: the public pages (authPaths), the join gate and `/home`,
// where a guest signs in from the site. /auth/* carries tokens, so it never counts.
const isFunnelPath = (path: string) =>
  !path.startsWith('/auth/') && (isPublicPath(path) || JOIN_PATH.test(path) || path === '/home')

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
  return isFunnelPath(path) ? parsed.origin + path : null
}
