import { Analytics } from '@vercel/analytics/react'
import { beforeSend } from './pageView'

/** Vercel Web Analytics: the signed-out funnel (G5b) and members' page views under `/m` (UA1). */
export default function PageAnalytics() {
  return <Analytics beforeSend={beforeSend} />
}
