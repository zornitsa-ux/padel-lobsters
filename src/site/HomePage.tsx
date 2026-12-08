import { APP_SIGN_IN } from '../lib/guestHome.js'
import { HOME } from './copy.js'
import { BLOCK_ATTR, NEXT_EVENT_URL, PHOTO_WALL_URL } from './headScripts.js'
import { EVENTS_PATH, EventsButton, linkClass } from './pageParts.js'

export function HomePage() {
  const { steps } = HOME
  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <h1 className="text-3xl font-bold leading-tight">{HOME.heading}</h1>
        <p className="text-lg leading-relaxed">{HOME.intro}</p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <EventsButton label={HOME.eventsCta} />
          <a href={APP_SIGN_IN} className={linkClass}>
            {HOME.signIn}
          </a>
        </p>
      </section>
      <div {...{ [BLOCK_ATTR]: PHOTO_WALL_URL }} hidden />
      <div {...{ [BLOCK_ATTR]: NEXT_EVENT_URL }} hidden />
      <section className="space-y-4">
        <h2 className="text-xl font-bold">{HOME.joinHeading}</h2>
        <ol className="space-y-3 list-decimal pl-5">
          <li>
            <a href={EVENTS_PATH} className={linkClass}>
              {steps.event.lead}
            </a>{' '}
            {steps.event.rest}
          </li>
          <li>
            <a href={APP_SIGN_IN} data-group-link className={linkClass}>
              {steps.group.lead}
            </a>{' '}
            {steps.group.rest}
          </li>
          <li>
            <strong>{steps.friend.lead}</strong> {steps.friend.rest}
          </li>
        </ol>
      </section>
    </div>
  )
}
