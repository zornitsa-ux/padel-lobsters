import { Lightbulb } from 'lucide-react'
import { LinkCard, LinkCardIcon } from '../../components/ui/LinkCard'
import { useApp } from '../../context/useApp'
import { useSettings } from './useSettings'

/** UA2: opens the WhatsApp feedback group. Members only, and only once an admin has set the link. */
export function FeedbackLink() {
  const { session } = useApp()
  const { data: settings } = useSettings()
  if (!session || !settings?.feedbackLink) return null
  return (
    <LinkCard
      href={settings.feedbackLink}
      external
      leading={
        <LinkCardIcon>
          <Lightbulb size={16} />
        </LinkCardIcon>
      }
      title="Idea or problem?"
      subtitle="Tell us in the app feedback group on WhatsApp"
    />
  )
}
