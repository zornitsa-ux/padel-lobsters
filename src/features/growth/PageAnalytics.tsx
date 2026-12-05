import { useCallback, useRef } from 'react'
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/react'
import { useApp } from '../../context/useApp'
import { pageView } from './pageView'

/**
 * Vercel Web Analytics: the signed-out funnel (G5b) and members' page views under `/m` (UA1).
 * The session is read through a ref set during render, so a page view right after signing in
 * or out is already sorted, and the callback stays stable.
 */
export default function PageAnalytics() {
  const { session } = useApp()
  const sessionRef = useRef(session)
  sessionRef.current = session
  const beforeSend = useCallback((event: BeforeSendEvent) => {
    const current = sessionRef.current
    const url = pageView({
      url: event.url,
      signedIn: Boolean(current),
      ownId: current?.user?.id ?? null,
    })
    return url ? { ...event, url } : null
  }, [])
  return <Analytics beforeSend={beforeSend} />
}
