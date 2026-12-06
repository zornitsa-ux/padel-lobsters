import { HOW_IT_WORKS } from './copy.js'
import { EventsButton, PageIntro, PageSection, Paragraphs, linkClass } from './pageParts.js'

export function HowItWorksPage() {
  return (
    <div className="space-y-10">
      <PageIntro heading={HOW_IT_WORKS.heading}>
        <p className="text-lg leading-relaxed">{HOW_IT_WORKS.intro}</p>
      </PageIntro>
      {HOW_IT_WORKS.sections.map(({ heading, paragraphs }) => (
        <PageSection key={heading} heading={heading}>
          <Paragraphs paragraphs={paragraphs} />
        </PageSection>
      ))}
      <p className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <EventsButton label={HOW_IT_WORKS.eventsCta} />
        <span>
          {HOW_IT_WORKS.faqLead}{' '}
          <a href="/faq" className={linkClass}>
            {HOW_IT_WORKS.faqLink}
          </a>
        </span>
      </p>
    </div>
  )
}
