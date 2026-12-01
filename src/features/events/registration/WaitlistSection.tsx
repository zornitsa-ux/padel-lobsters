import { Clock, X } from 'lucide-react'
import { IconButton } from '../../../components/ui/IconButton'
import { PlayerRow } from '../../../components/ui/PlayerRow'
import type { NormalisedRegistration } from '../registrationQueries'
import type { DisplayName, GetPlayer } from './utils'
import { Button } from '../../../components/ui/Button'
import { ListCard, ListRow } from '../../../components/ui/ListCard'
import { Section } from '../../../components/ui/Section'
import { RankMarker } from '../../../components/ui/RankMarker'

interface WaitlistSectionProps {
  hidden: boolean
  /** From the lock the waitlist is closed: no one is confirmed or removed. */
  locked: boolean
  waitlisted: NormalisedRegistration[]
  getPlayer: GetPlayer
  displayName: DisplayName
  isAdmin: boolean
  onMoveToRegistered: (reg: NormalisedRegistration) => void
  onCancel: (reg: NormalisedRegistration) => void
}

export default function WaitlistSection({
  hidden,
  locked,
  waitlisted,
  getPlayer,
  displayName,
  isAdmin,
  onMoveToRegistered,
  onCancel,
}: WaitlistSectionProps) {
  if (hidden || waitlisted.length === 0) return null

  return (
    <Section
      icon={<Clock className="text-lob-warning-solid" />}
      title={`Waitlist (${waitlisted.length})`}
    >
      <ListCard>
        {waitlisted.map((reg, idx) => {
          const p = getPlayer(reg.playerId)
          if (!p) return null

          return (
            <ListRow key={reg.id}>
              <PlayerRow
                player={p}
                avatarTone="bg-lob-warning-soft text-lob-warning"
                prefix={<RankMarker rank={idx + 1} kind="waitlist" />}
                name={displayName(p)}
                subtitle={`Waitlist position ${idx + 1}`}
                trailing={
                  isAdmin &&
                  !locked && (
                    <div className="flex gap-1">
                      <Button variant="neutral" size="sm" onClick={() => onMoveToRegistered(reg)}>
                        Confirm
                      </Button>
                      <IconButton
                        onClick={() => onCancel(reg)}
                        aria-label="Remove from waitlist"
                        variant="destructive"
                        size="sm"
                      >
                        <X />
                      </IconButton>
                    </div>
                  )
                }
              />
            </ListRow>
          )
        })}
      </ListCard>
    </Section>
  )
}
