import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { CardLink } from './CardLink'
import { linkOrActionProps, type LinkOrAction } from './action'

export interface LinkCardContentProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Icon tile on the left. Omit for the text-only variant. */
  leading?: ReactNode
  /** Badges or other status shown before the chevron. */
  trailing?: ReactNode
}

type LinkCardProps = LinkCardContentProps & { className?: string } & LinkOrAction

export function LinkCard({ to, href, external, onClick, className, ...content }: LinkCardProps) {
  return (
    <CardLink
      layout="row"
      className={className}
      {...linkOrActionProps({ to, href, external, onClick })}
    >
      <LinkCardContent {...content} />
    </CardLink>
  )
}

/** Title, subtitle, leading, trailing and chevron; shared with `LinkRow`. */
export function LinkCardContent({ title, subtitle, leading, trailing }: LinkCardContentProps) {
  return (
    <>
      {leading}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-lob-dark line-clamp-2 break-words">{title}</p>
        {subtitle && <div className="caption mt-0.5">{subtitle}</div>}
      </div>
      {trailing && <div className="flex items-center gap-1 flex-shrink-0">{trailing}</div>}
      <ChevronRight size={16} className="text-lob-muted-light flex-shrink-0" aria-hidden="true" />
    </>
  )
}

interface LinkCardIconProps {
  children: ReactNode
  /** `warning` flags a row that needs attention. */
  tone?: 'default' | 'warning'
}

const ICON_TONES = {
  default: 'bg-lob-cream text-lob-teal',
  warning: 'bg-lob-warning-light text-lob-warning',
}

/** Standard leading tile for LinkCard. */
export function LinkCardIcon({ children, tone = 'default' }: LinkCardIconProps) {
  return (
    <div
      className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${ICON_TONES[tone]}`}
      aria-hidden="true"
    >
      {children}
    </div>
  )
}
