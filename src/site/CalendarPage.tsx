import { renderToStaticMarkup } from 'react-dom/server'
import { Badge } from '../components/ui/Badge.js'
import { CardLink } from '../components/ui/CardLink.js'
import { EventHeading } from '../features/events/EventHeading.js'
import { isOpenToJoin, type PublicEvent } from '../features/events/public/publicEventHelpers.js'
import { formatLabel } from '../lib/formatLabels.js'
import { splitCalendarEvents } from './calendarEvents.js'
import { CALENDAR, HOME } from './copy.js'
import { renderDocument } from './document.js'
import { EventSummary } from './EventCard.js'
import { PageIntro, PageSection, linkClass } from './pageParts.js'
import { SiteLayout } from './SiteLayout.js'

// The events calendar and Home's next event, drawn by `api/site` (DECISIONS
// D-15). Props only. No player names (D-6).

const eventPath = ({ event }: { event: PublicEvent }): string => `/events/${event.id}/info`

// An event's heading with its own labels, for one that takes no sign-ups.
function ClosedEvent({
  event,
  label,
  showYear,
}: {
  event: PublicEvent
  label: string
  showYear?: boolean
}) {
  return (
    <CardLink href={eventPath({ event })}>
      <div className="flex items-start gap-3">
        <EventHeading event={event} showYear={showYear}>
          <div className="flex flex-wrap gap-1.5 pt-2">
            {formatLabel(event.format) && (
              <Badge tone="neutral" label={formatLabel(event.format)} />
            )}
            {label && <Badge tone="neutral" label={label} />}
          </div>
        </EventHeading>
      </div>
    </CardLink>
  )
}

// Price and spots left only while the event takes sign-ups, as on its own page.
function UpcomingEvent({ event, now }: { event: PublicEvent; now: Date }) {
  if (!isOpenToJoin({ event, now })) return <ClosedEvent event={event} label={CALENDAR.closed} />
  return (
    <CardLink href={eventPath({ event })}>
      <EventSummary event={event} />
    </CardLink>
  )
}

const playersLabel = ({ event }: { event: PublicEvent }): string => {
  if (event.registeredCount <= 0) return ''
  return `${event.registeredCount} ${event.registeredCount === 1 ? 'player' : 'players'}`
}

/** `events` is null when they couldn't be read. */
function CalendarPage({ events, now }: { events: PublicEvent[] | null; now: Date }) {
  const { upcoming, past } = splitCalendarEvents({ events: events ?? [], now })
  return (
    <div className="space-y-10">
      <PageIntro heading={CALENDAR.heading}>
        <p className="text-lg leading-relaxed">{CALENDAR.intro}</p>
      </PageIntro>
      <PageSection heading={CALENDAR.upcomingHeading}>
        {events === null && (
          <p className="leading-relaxed">
            {CALENDAR.loadFailed}{' '}
            <a href="/events" className={linkClass}>
              {CALENDAR.loadFailedLink}
            </a>
          </p>
        )}
        {events !== null && upcoming.length === 0 && (
          <p className="leading-relaxed">{CALENDAR.noUpcoming}</p>
        )}
        {upcoming.map((event) => (
          <UpcomingEvent key={event.id} event={event} now={now} />
        ))}
      </PageSection>
      {past.length > 0 && (
        <PageSection heading={CALENDAR.pastHeading}>
          {past.map((event) => (
            <ClosedEvent key={event.id} event={event} label={playersLabel({ event })} showYear />
          ))}
        </PageSection>
      )}
    </div>
  )
}

export const renderCalendarPage = ({
  events,
  now,
  stylesheets,
}: {
  events: PublicEvent[] | null
  now: Date
  stylesheets: readonly string[]
}): string =>
  renderDocument({
    head: { title: CALENDAR.title, description: CALENDAR.description, path: '/calendar' },
    stylesheets,
    body: renderToStaticMarkup(
      <SiteLayout>
        <CalendarPage events={events} now={now} />
      </SiteLayout>,
    ),
  })

/** The block Home loads under its intro: the soonest upcoming event, or nothing. */
export function renderNextEvent({ events, now }: { events: PublicEvent[]; now: Date }): string {
  const [event] = splitCalendarEvents({ events, now }).upcoming
  if (!event) return ''
  return renderToStaticMarkup(
    <PageSection heading={HOME.nextEventHeading}>
      <UpcomingEvent event={event} now={now} />
    </PageSection>,
  )
}
