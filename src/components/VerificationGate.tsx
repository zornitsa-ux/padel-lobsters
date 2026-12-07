import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { UserPlus } from 'lucide-react'
import { isPublicPath } from '../lib/authPaths'
import { guestHomeGoesToSite, siteHomeUrl } from '../lib/guestHome'
import { hasStoredSession } from '../lib/storedSession'
import { RouteFallback } from './ui/RouteFallback'
import { IncompleteAccountPanel } from '../features/auth/IncompleteAccountPanel'
import { useSessionCheck } from '../features/auth/useSessionCheck'
import SignInForm from '../features/auth/SignInForm'
import { parseSignInDeepLink } from '../features/auth/useSignInDeepLink'
import { Button } from './ui/Button'

// The gate itself is entry-critical — it decides what the first paint shows.
// The signup form is not: it only renders once someone taps "sign up", and it
// carries the country picker with it.
const SignupRequest = lazy(() => import('./SignupRequest'))

/**
 * Verification gate.
 *
 * Wraps the page render inside App. Three outcomes, in order:
 *
 *   1. AppContext is still hydrating → render nothing (avoid UI flash).
 *   2. Current page is in PUBLIC_PAGES (see src/lib/authPaths.js) → render
 *      children regardless of role. Guests can browse upcoming tournaments,
 *      event detail, and any other allowlisted surface without signing in.
 *   3. Current page is protected (default) → require a non-guest role;
 *      otherwise show the auth card. A guest on a plain `/home` goes to the
 *      site instead.
 *
 * Auth card modes:
 *   - signin (default): SignInForm (email code or password).
 *   - signup: self-serve native signup (email code).
 */
type GateMode = 'signin' | 'signup'

export default function VerificationGate({ children }: { children?: React.ReactNode }) {
  const { role, session, sessionSettled } = useApp()
  const check = useSessionCheck({ session, sessionSettled })
  const location = useLocation()
  const [mode, setMode] = useState<GateMode>('signin')
  const [initialEmail] = useState(() => parseSignInDeepLink({ search: location.search }).email)

  // Incremented every time the user enters signup mode. Passed as the
  // `key` on <SignupRequest/> so each entry starts from a fresh form.
  const [signupKey, setSignupKey] = useState(0)
  const enterSignup = () => {
    setMode('signup')
    setSignupKey((k) => k + 1)
  }

  // `?signup=1` (the guest event page's "Join" link) opens straight into
  // signup, and its absence back into sign-in. The gate stays mounted across
  // routes, so the mode follows the URL on every navigation.
  const wantsSignup = new URLSearchParams(location.search).has('signup')
  useEffect(() => {
    if (wantsSignup) enterSignup()
    else setMode('signin')
  }, [wantsSignup, location.pathname])

  // Switching into signup grows the card ~3x; the browser keeps the old scroll
  // position, so reset the overlay and window to the top on every mode change.
  // The rAF follow-up re-pins after iOS Safari's own post-focus adjustment.
  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const toTop = () => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
      } catch {
        /* older browsers */
      }
    }
    toTop()
    const raf = requestAnimationFrame(toTop)
    return () => cancelAnimationFrame(raf)
  }, [mode])

  // A guest on `/home` who didn't come to sign in belongs on the site, which
  // is a page outside the app: a full load, not a route (see guestHome.ts).
  // A stale saved session stays for the sign-in card: the site would send it
  // straight back (CONTRACTS C-7).
  const toSite =
    sessionSettled &&
    !session &&
    role === 'guest' &&
    !hasStoredSession() &&
    guestHomeGoesToSite(location)
  const siteUrl = toSite ? siteHomeUrl(location) : null
  useEffect(() => {
    if (siteUrl) window.location.replace(siteUrl)
  }, [siteUrl])

  // Hold children back until auth has resolved: role is 'guest' until then,
  // so rendering early flashes the sign-in overlay at an already-signed-in user.
  if (!sessionSettled) return null
  // The check is a safety net: while it runs the page renders as usual, so a
  // sign-in never unmounts the page and a reload never waits on it.
  if (check.status === 'incomplete') return <IncompleteAccountPanel />
  // Signed in but role-less while the check runs: not a guest, so no sign-in overlay.
  if (check.status === 'pending' && session && role === 'guest') return null
  if (isPublicPath(location.pathname)) return <>{children}</>
  if (role !== 'guest') return <>{children}</>
  if (toSite) return null

  // Signup renders the full profile form, which needs a wider card. Anchor it
  // to the top: `justify-center` on a tall child overflows above the scroll
  // origin and cuts off the header.
  const cardWidth = mode === 'signup' ? 'max-w-md' : 'max-w-sm'
  const alignClasses =
    mode === 'signup'
      ? 'items-start justify-start'
      : 'items-start sm:items-center justify-start sm:justify-center'

  return (
    <div
      ref={scrollRef}
      className={`fixed inset-0 bg-header flex flex-col ${alignClasses} p-6 z-[100] overflow-y-auto`}
    >
      <div
        className={`bg-white rounded-3xl p-6 sm:p-8 shadow-2xl w-full ${cardWidth} space-y-5 my-6 mx-auto`}
      >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-lob-cream mb-3">
            <span className="text-4xl">🦞</span>
          </div>
          <h1 className="text-xl font-extrabold text-lob-dark">Padel Lobsters</h1>
          <p className="caption mt-1">
            {mode === 'signin' && 'Sign in with your email to continue.'}
            {mode === 'signup' && 'New here? Set up your Lobster profile.'}
          </p>
        </div>

        {mode === 'signin' && (
          <>
            <SignInForm variant="page" initialEmail={initialEmail} />
            <Button variant="secondary" fullWidth icon={<UserPlus />} onClick={enterSignup}>
              New here? Sign up
            </Button>
          </>
        )}

        {mode === 'signup' && (
          <Suspense fallback={<RouteFallback />}>
            <SignupRequest key={signupKey} compact onBack={() => setMode('signin')} />
          </Suspense>
        )}
      </div>

      {mode === 'signin' && (
        <p className="text-xs text-white/60 mt-6 text-center">
          You need to sign in once on this device. We'll remember you after.
        </p>
      )}
    </div>
  )
}
