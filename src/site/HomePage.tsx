import { HOME } from './copy.js'

const linkClass = 'font-semibold text-lob-teal underline underline-offset-4'

export function HomePage() {
  const { steps } = HOME
  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <h1 className="text-3xl font-bold leading-tight">{HOME.heading}</h1>
        <p className="text-lg leading-relaxed">{HOME.intro}</p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <a href="/events" className="rounded-full bg-lob-teal text-white font-semibold px-5 py-3">
            {HOME.eventsCta}
          </a>
          <a href="/home" className={linkClass}>
            {HOME.signIn}
          </a>
        </p>
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-bold">{HOME.joinHeading}</h2>
        <ol className="space-y-3 list-decimal pl-5">
          <li>
            <a href="/events" className={linkClass}>
              {steps.event.lead}
            </a>{' '}
            {steps.event.rest}
          </li>
          <li>
            <a href="/home" data-group-link className={linkClass}>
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
