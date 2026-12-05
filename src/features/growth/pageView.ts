import { funnelPageView } from './funnelPageView'

/** Signed-in views go under this prefix, so they never mix with the signed-out funnel (G5b). */
export const MEMBER_PREFIX = '/m'

// The segment after these sections is an ID, unless it's one of the fixed children.
const ID_SECTIONS: Record<string, readonly string[]> = {
  community: ['shop'],
  events: [],
  league: ['seasons'],
  transfer: [],
}
const LOOKS_LIKE_ID = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

const collapseSegment = ({
  segments,
  index,
  ownId,
}: {
  segments: string[]
  index: number
  ownId: string | null
}): string => {
  const segment = segments[index]
  const fixedChildren =
    index === 2 && Object.hasOwn(ID_SECTIONS, segments[1]) ? ID_SECTIONS[segments[1]] : undefined
  if (fixedChildren && !fixedChildren.includes(segment)) {
    return segments[1] === 'community' && segment === ownId ? 'me' : ':id'
  }
  return LOOKS_LIKE_ID.test(segment) ? ':id' : segment
}

/** A member's page as a path with no IDs: `/community/:id`, own profile as `/community/me`. */
export function memberPath({ path, ownId }: { path: string; ownId: string | null }): string {
  const segments = path.split('/')
  return segments.map((_, index) => collapseSegment({ segments, index, ownId })).join('/')
}

/**
 * UA1: the URL to send for a page view, or null to send nothing. Signed out: the G5b funnel
 * pages only. Signed in: every page except `/auth/*`, as origin + `/m` + the path with IDs
 * collapsed. The query and hash are always dropped: they can carry `?email=` or tokens.
 */
export function pageView({
  url,
  signedIn,
  ownId,
}: {
  url: string
  signedIn: boolean
  ownId: string | null
}): string | null {
  if (!signedIn) return funnelPageView({ url })
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const path = parsed.pathname.replace(/(.)\/$/, '$1')
  if (path === '/auth' || path.startsWith('/auth/')) return null
  return parsed.origin + MEMBER_PREFIX + memberPath({ path, ownId })
}
