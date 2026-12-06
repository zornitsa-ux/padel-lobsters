import { ABOUT } from './copy.js'
import { PageIntro, PageSection, Paragraphs } from './pageParts.js'

export function AboutPage() {
  const { organizers } = ABOUT
  return (
    <div className="space-y-10">
      <PageIntro heading={ABOUT.heading}>
        <Paragraphs paragraphs={ABOUT.blurb} />
      </PageIntro>
      {organizers.length > 0 && (
        <PageSection heading={ABOUT.organizersHeading}>
          <ul className="flex flex-wrap gap-x-6 gap-y-3">
            {organizers.map(({ name, country }) => (
              <li key={name} className="flex items-center gap-2 font-semibold">
                <img src={`/flags/${country}.svg`} alt="" width="24" height="18" />
                {name}
              </li>
            ))}
          </ul>
        </PageSection>
      )}
    </div>
  )
}
