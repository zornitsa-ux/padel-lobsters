import type { BeforeSendEvent } from '@vercel/analytics/react'
import { getAuthSnapshot } from '../../lib/authSnapshot'
import { funnelPageView } from './funnelPageView'

const MEMBER_PREFIX = '/m'

// Every fixed word in the app's paths. Any other segment is an ID, a name or a token, and goes
// as `:id`; pageView.test.ts fails when a route adds a word that isn't here.
export const PATH_WORDS: ReadonlySet<string> = new Set([
  'account',
  'admin',
  'auth',
  'community',
  'confirm',
  'design',
  'events',
  'finish-account',
  'goodbye',
  'group-stage',
  'history',
  'home',
  'info',
  'join',
  'league',
  'levelling',
  'lobster-way',
  'manage',
  'me',
  'merch',
  'oscars',
  'profile',
  'results',
  'schedule',
  'scores',
  'seasons',
  'settings',
  'shop',
  'team-invites',
  'transfer',
])

/** A member's page as a path with no IDs: `/community/:id`; your own id there as `/community/me` (it redirects to `/account/profile`). */
const memberPath = ({ path, ownId }: { path: string; ownId: string | null }): string => {
  const [, section, ...rest] = path.split('/')
  const segments = [section, ...rest].map((segment, i) => {
    if (segment === '' || PATH_WORDS.has(segment)) return segment
    return i === 1 && section === 'community' && segment === ownId ? 'me' : ':id'
  })
  return '/' + segments.join('/')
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

/** Vercel's `beforeSend`: the auth state is read at send time, from the auth callback's snapshot. */
export function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  const { signedIn, userId } = getAuthSnapshot()
  const url = pageView({ url: event.url, signedIn, ownId: userId })
  return url ? { ...event, url } : null
}
