import { Navigate, Outlet, useParams } from 'react-router-dom'
import { PageHeader } from '../../../components/ui/PageHeader'
import { RouteFallback } from '../../../components/ui/RouteFallback'
import { AlertBox } from '../../../components/ui/AlertBox'
import ShareEventButton from '../ShareEventButton'
import { usePublicEvents } from './usePublicEvents'
import type { PublicEvent } from './publicEventHelpers'
import { EventCard } from '../../../site/EventCard'
import { loadFailed } from '../../../lib/queryState'

function usePublicEventFromUrl() {
  const { id } = useParams()
  const query = usePublicEvents()
  const event: PublicEvent | null = (query.data ?? []).find((e) => e.id === id) ?? null
  return { event, isPending: query.isPending, failed: loadFailed(query) }
}

// Signed-out shell for /events/:id: the event's name, and no member tabs.
export function GuestEventShell() {
  const { event, isPending, failed } = usePublicEventFromUrl()
  if (isPending) return <RouteFallback />
  // Keep the shared URL on a failed load so a reload can still reach the event.
  if (failed) {
    return <AlertBox variant="error">Couldn&apos;t load this event. Reload to try again.</AlertBox>
  }
  if (!event) return <Navigate to="/events" replace />
  return (
    <div className="-mx-4">
      <PageHeader
        title={event.name}
        backLink={{ to: '/events', label: 'Events' }}
        rightAction={<ShareEventButton event={event} registeredCount={event.registeredCount} />}
      />
      <div className="px-4 pt-4">
        <Outlet />
      </div>
    </div>
  )
}

// Signed-out /events/:id/info: the card the server drew for this URL.
export function GuestEventInfo() {
  const { event } = usePublicEventFromUrl()
  return event && <EventCard event={event} />
}
