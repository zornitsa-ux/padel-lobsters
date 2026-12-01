import type { ReactNode } from 'react'
import { CheckCircle, UserRoundX } from 'lucide-react'
import type { MyRegistrationSummary } from '../nextMatch'
import { Button } from '../../../components/ui/Button'
import { TextButton } from '../../../components/ui/TextButton'
import WaitlistNotice from './WaitlistNotice'
import { AlertBox } from '../../../components/ui/AlertBox'
import { isSettled, isUnpaid } from '../paymentStatus'
import PaymentStatusBadge from './PaymentStatusBadge'
import LevellingCard from '../../levelling/LevellingCard'
import RegistrationClosedNotice from './RegistrationClosedNotice'

interface JoinEventCardProps {
  /** Derived by `myRegistrationSummary` — the same source /me reads. */
  summary: MyRegistrationSummary
  isEventFull: boolean
  /** Whether this event can take a payment at all (Tikkie configured). */
  hasTikkie: boolean
  registering: boolean
  /** Set when the sign-up failed; blank otherwise. */
  error?: string
  onRegister: () => void
  /** Sends the player to /me, which owns the payment flow. */
  onGoToPayment: () => void
  /** Shown under "You're registered": the moment to ask them to bring a friend. */
  share?: ReactNode
  /** The viewer hasn't levelled yet: the levelling card stands in for Register (and the waitlist). */
  needsLevelling?: boolean
  /** Past the lock: signups and the waitlist are closed (EV-D12). */
  closed?: boolean
}

/**
 * Sign-up on the Info tab: the player's own way in, right where they are
 * reading about the event. Deliberately narrow — it registers, joins the
 * waitlist, and reports which of those happened. Payment lives on /me, so an
 * outstanding balance links there rather than duplicating the Tikkie flow.
 */
export default function JoinEventCard({
  summary,
  isEventFull,
  hasTikkie,
  registering,
  error,
  onRegister,
  onGoToPayment,
  share,
  needsLevelling = false,
  closed = false,
}: JoinEventCardProps) {
  if (summary.status === 'not_registered' || summary.status === 'cancelled') {
    if (closed) return <RegistrationClosedNotice />
    if (needsLevelling) return <LevellingCard place="event" />
    const wasCancelled = summary.status === 'cancelled'
    return (
      <div className="card space-y-3">
        <p className="text-sm text-lob-muted flex items-center gap-2">
          {wasCancelled ? (
            <>
              <UserRoundX size={14} className="text-lob-muted flex-shrink-0" />
              Your registration was cancelled.
            </>
          ) : isEventFull ? (
            'This event is full — join the waitlist and you’ll get the next spot that opens.'
          ) : (
            "You haven't signed up yet."
          )}
        </p>
        <Button onClick={onRegister} disabled={registering} fullWidth>
          {registering
            ? 'Signing up…'
            : isEventFull
              ? 'Join the waitlist'
              : wasCancelled
                ? 'Register again'
                : 'Register for this event'}
        </Button>
        {error && (
          <AlertBox variant="error" size="sm">
            {error}
          </AlertBox>
        )}
      </div>
    )
  }

  if (summary.status === 'waitlisted') {
    // No one is promoted from the lock, so no spot will open.
    if (closed) return <RegistrationClosedNotice />
    return <WaitlistNotice position={summary.waitlistPosition} />
  }

  const ps = summary.paymentStatus
  const isConfirmed = isSettled(ps)
  const needsPayment = isUnpaid(ps) && hasTikkie

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle size={14} className="text-lob-success-solid flex-shrink-0" />
          <span className="text-sm font-semibold text-lob-dark">You&apos;re registered</span>
        </div>
        {/* The viewer's own settled spot reads Confirmed, also when it came by transfer. */}
        {isConfirmed ? (
          <PaymentStatusBadge paymentStatus="paid" />
        ) : needsPayment ? (
          <TextButton tone="primary" onClick={onGoToPayment}>
            Pay on the You tab
          </TextButton>
        ) : null}
      </div>
      {share}
    </div>
  )
}
