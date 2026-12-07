import type { ReactNode } from 'react'

export const linkClass = 'font-semibold text-lob-teal underline underline-offset-4'

export function PageIntro({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-bold leading-tight">{heading}</h1>
      {children}
    </section>
  )
}

export function PageSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{heading}</h2>
      {children}
    </section>
  )
}

export function Paragraphs({ paragraphs }: { paragraphs: readonly string[] }) {
  return (
    <>
      {paragraphs.map((text) => (
        <p key={text} className="leading-relaxed">
          {text}
        </p>
      ))}
    </>
  )
}

/** The public events calendar, where the site sends visitors to pick an event. */
export const EVENTS_PATH = '/calendar'

export function EventsButton({ label }: { label: string }) {
  return (
    <a href={EVENTS_PATH} className="rounded-full bg-lob-teal text-white font-semibold px-5 py-3">
      {label}
    </a>
  )
}
