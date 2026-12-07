// Sign-in links that fall back to the site root carry their tokens in the URL.
export const AUTH_PARAMS =
  /(^|[#&?])(access_token=|token_hash=|error_description=|code=[0-9a-f]{8}-)/

/** The public site's Home, a page outside the app (docs/public-site). */
const SITE_HOME = '/'

/** The site's Home with the visitor's query string, so campaign tags survive the move. */
export const siteHomeUrl = ({ search }: { search: string }): string => SITE_HOME + search

/** The app's sign-in from outside it. Without the marker a guest on `/home` goes back to the site. */
export const APP_SIGN_IN = '/home?signin=1'

/**
 * Whether a signed-out visitor at this URL belongs on the site instead: `/home`
 * itself, unless they came to sign in or sign up, or the URL carries sign-in
 * tokens. The caller checks that nobody is signed in.
 */
export function guestHomeGoesToSite({
  pathname,
  search,
  hash,
}: {
  pathname: string
  search: string
  hash: string
}): boolean {
  if (pathname !== '/home' && pathname !== '/home/') return false
  const params = new URLSearchParams(search)
  return !params.has('signin') && !params.has('signup') && !AUTH_PARAMS.test(search + hash)
}
