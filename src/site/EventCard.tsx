import { CalendarCheck, LogIn, UserPlus } from 'lucide-react'
import { ActionRow } from '../components/ui/ActionRow.js'
import { AlertBox } from '../components/ui/AlertBox.js'
import { Badge } from '../components/ui/Badge.js'
import { Button } from '../components/ui/Button.js'
import { EmptyState } from '../components/ui/EmptyState.js'
import { EventHeading } from '../features/events/EventHeading.js'
import { pricePerEntry } from '../features/events/eventHelpers.js'
import {
  isFull,
  isOpenToJoin,
  joinPath,
  spotsLabel,
  type PublicEvent,
} from '../features/events/public/publicEventHelpers.js'
import { fmtEur } from '../lib/format.js'
import { formatLabel } from '../lib/formatLabels.js'

// The public event card: drawn by the server on the event page and by the app
// for signed-out visitors (public-site D-4), so both say the same thing. Props
// only, and links through the router the caller provides. No player names.

const priceLabel = ({ event }: { event: PublicEvent }): string => {
  const price = pricePerEntry(event)
  if (price <= 0) return 'Free'
  return `${fmtEur(price)}${event.entryMode === 'team' ? ' per team' : ' pp'}`
}

/** Event facts for a signed-out visitor: what, when, where, cost, room left. */
export function EventSummary({ event }: { event: PublicEvent }) {
  return (
    <div className="flex items-start gap-3">
      <EventHeading event={event} showDuration>
        <div className="flex flex-wrap gap-1.5 pt-2">
          {formatLabel(event.format) && <Badge tone="neutral" label={formatLabel(event.format)} />}
          <Badge tone="neutral" label={priceLabel({ event })} />
          <Badge tone={isFull({ event }) ? 'warning' : 'success'} label={spotsLabel({ event })} />
        </div>
      </EventHeading>
    </div>
  )
}

function JoinActions({ event }: { event: PublicEvent }) {
  const full = isFull({ event })
  return (
    <div className="space-y-3">
      {full && (
        <AlertBox variant="warning" size="sm" title="This event is full">
          Someone usually cancels. Join and you&apos;ll go on the waitlist.
        </AlertBox>
      )}
      <ActionRow>
        <Button to={joinPath({ event })} icon={<UserPlus />} grow>
          {full ? 'Join to get on the waitlist' : 'Join to play'}
        </Button>
        <Button to={`/events/${event.id}/join`} variant="secondary" icon={<LogIn />}>
          Sign in
        </Button>
      </ActionRow>
    </div>
  )
}

/** The event's facts, a way in while sign-ups are open, and its description. */
export function EventCard({ event, now }: { event: PublicEvent; now?: Date }) {
  const open = isOpenToJoin({ event, now })
  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <EventSummary event={event} />
        {open && <JoinActions event={event} />}
      </div>
      {!open && (
        <EmptyState
          icon={<CalendarCheck />}
          title="Sign-ups are closed"
          description="See what's coming up next."
          action={<Button to="/events">Upcoming events</Button>}
        />
      )}
      {event.notes.trim() && (
        <div className="card">
          <p className="text-sm text-lob-slate leading-relaxed whitespace-pre-line">
            {event.notes}
          </p>
        </div>
      )}
    </div>
  )
}
