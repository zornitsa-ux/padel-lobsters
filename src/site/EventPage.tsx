import { StaticRouter } from 'react-router-dom/server.js'
import { renderToStaticMarkup } from 'react-dom/server'
import { SITE_NAME } from '../../siteMeta.js'
import type { PublicEvent } from '../features/events/public/publicEventHelpers.js'
import { EventCard } from './EventCard.js'

/**
 * What the server draws on `/events/:id/info` before the app mounts over it
 * (public-site D-3): the app's frame for a signed-out visitor, without its
 * buttons, around the card the app draws next.
 */
function EventPage({ event, now }: { event: PublicEvent; now: Date }) {
  return (
    <div className="min-h-screen bg-lob-cream max-w-md mx-auto">
      <header className="text-white px-4 pt-4 pb-3 bg-header flex items-center gap-3">
        <img src="/logo-256.webp" alt="" width="40" height="40" className="rounded-full bg-white" />
        <div>
          <p className="font-bold text-base leading-tight tracking-tight">{SITE_NAME}</p>
          <p className="text-3xs opacity-60 leading-tight tracking-wide">
            Amsterdam Padel Community
          </p>
        </div>
      </header>
      <div className="bg-white px-4 pt-3 pb-3 border-b border-lob-line-strong">
        <a href="/events" className="block text-lob-teal text-xs font-semibold mb-1.5">
          Events
        </a>
        <h1 className="text-xl font-semibold text-lob-dark leading-snug">{event.name}</h1>
      </div>
      <main className="px-4 pt-4">
        <EventCard event={event} now={now} />
      </main>
    </div>
  )
}

export const renderEventPage = ({ event, now }: { event: PublicEvent; now: Date }): string =>
  renderToStaticMarkup(
    <StaticRouter location={`/events/${event.id}/info`}>
      <EventPage event={event} now={now} />
    </StaticRouter>,
  )
