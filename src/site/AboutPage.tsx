import { Fragment } from 'react'
import { CONTACT_EMAIL } from '../../siteMeta.js'
import { ABOUT } from './copy.js'
import { PageIntro, PageSection, Paragraphs, linkClass } from './pageParts.js'

const separator = ({ index, count }: { index: number; count: number }): string => {
  if (index === count - 1) return '.'
  return index === count - 2 ? ', and ' : ', '
}

export function AboutPage() {
  const { who, why } = ABOUT
  return (
    <div className="space-y-10">
      <PageIntro heading={ABOUT.heading}>
        <Paragraphs paragraphs={ABOUT.story} />
        <p className="font-semibold">{ABOUT.signOff}</p>
      </PageIntro>
      <PageSection heading={who.heading}>
        <Paragraphs paragraphs={who.paragraphs} />
        <p className="leading-relaxed">
          {who.organizersLead}{' '}
          {who.organizers.map(({ name, country, countryName, note }, index) => (
            <Fragment key={name}>
              {name}{' '}
              <img
                src={`/flags/${country}.svg`}
                alt={countryName}
                width="20"
                height="15"
                className="inline align-baseline"
              />{' '}
              ({note}){separator({ index, count: who.organizers.length })}
            </Fragment>
          ))}{' '}
          {who.contactLead}{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
            {CONTACT_EMAIL}
          </a>
        </p>
      </PageSection>
      <PageSection heading={why.heading}>
        <Paragraphs paragraphs={why.paragraphs} />
      </PageSection>
    </div>
  )
}
