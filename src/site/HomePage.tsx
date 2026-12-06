import { SITE_DESCRIPTION, SITE_NAME } from '../../siteMeta.js'

export function HomePage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">{SITE_NAME}</h1>
      <p className="text-lg">{SITE_DESCRIPTION}</p>
      <p className="flex gap-4 font-semibold">
        <a href="/events" className="text-lob-teal">
          See upcoming events
        </a>
        <a href="/home">Already a member? Sign in</a>
      </p>
    </div>
  )
}
