import { Users } from 'lucide-react'
import { LinkCard, LinkCardIcon } from '../../components/ui/LinkCard'

/** Opens About us on the public site: a page outside the app, so a full load. */
export function AboutUsLink() {
  return (
    <LinkCard
      href="/about"
      leading={
        <LinkCardIcon>
          <Users size={16} />
        </LinkCardIcon>
      }
      title="About us"
      subtitle="Who we are and why we started"
    />
  )
}
