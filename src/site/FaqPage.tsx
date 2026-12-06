import { CONTACT_EMAIL } from '../../siteMeta.js'
import { FAQ } from './copy.js'
import { EventsButton, PageIntro, PageSection, linkClass } from './pageParts.js'

export function FaqPage() {
  return (
    <div className="space-y-10">
      <PageIntro heading={FAQ.heading} />
      {FAQ.items.map(({ question, answer }) => (
        <PageSection key={question} heading={question}>
          <p className="leading-relaxed">{answer}</p>
        </PageSection>
      ))}
      <PageSection heading={FAQ.contactQuestion}>
        <p className="leading-relaxed">
          {FAQ.contactLead}{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
      </PageSection>
      <p>
        <EventsButton label={FAQ.eventsCta} />
      </p>
    </div>
  )
}
