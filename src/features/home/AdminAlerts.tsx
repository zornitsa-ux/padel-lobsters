import React from 'react'
import { AlertCircle } from 'lucide-react'
import type { NormalisedTournament } from '../../lib/normalise'
import type { NormalisedRegistration } from '../events/registrationQueries'
import { TextButton } from '../../components/ui/TextButton'
import { AlertBox } from '../../components/ui/AlertBox'

interface AdminAlertsProps {
  isAdmin: boolean
  unpaid: NormalisedRegistration[]
  upcomingEvent: NormalisedTournament | undefined
  onNavigate: (page: string, tournament?: NormalisedTournament) => void
}

// ── Admin alerts ──────────────────────────────────────── */
// The admin-only unpaid alert for the next event, shown only when someone
// hasn't paid. Merch orders used to be here; they live in Admin Tools now.
export default function AdminAlerts({
  isAdmin,
  unpaid,
  upcomingEvent,
  onNavigate,
}: AdminAlertsProps) {
  if (!isAdmin) return null

  return (
    <>
      {unpaid.length > 0 && (
        <AlertBox
          variant="warning"
          icon={<AlertCircle />}
          title={`${unpaid.length} player${unpaid.length > 1 ? 's' : ''} haven't paid yet`}
          action={
            <TextButton tone="warning" onClick={() => onNavigate('payments', upcomingEvent)}>
              View
            </TextButton>
          }
        />
      )}
    </>
  )
}
