import { useState } from 'react'
import { X } from 'lucide-react'
import type { Player } from '../../../../lib/normalise'
import { IconButton } from '../../../../components/ui/IconButton'
import type { TeamEntry } from '../../teams/teamTypes'
import PaymentStatusBadge from '../PaymentStatusBadge'
import ChangePartnerPanel from './ChangePartnerPanel'
import { TextButton } from '../../../../components/ui/TextButton'
import { Button } from '../../../../components/ui/Button'
import { ListRow } from '../../../../components/ui/ListCard'
import { RankMarker } from '../../../../components/ui/RankMarker'
import { NewLobsterBadge } from '../../../profile/NewLobsterBadge'

interface TeamRowProps {
  entry: TeamEntry
  label: string
  partnerName: string
  /** Team members at their first event (the New Lobster marker). */
  newcomerNames: string[]
  /** 1-based place in its list (registered or waitlist). */
  rank: number
  tournamentId: string
  candidates: Player[]
  displayName: (player: Player) => string
  notSignedInHint: string | null
  /** Left out from the lock, as Confirm is. */
  onCancel?: () => void
  onConfirm?: () => void
  canChangePartner: boolean
  /** From the lock the team is shown as confirmed, accepted or not (EV-D12). */
  locked: boolean
}

export default function TeamRow({
  entry,
  label,
  partnerName,
  newcomerNames,
  rank,
  tournamentId,
  candidates,
  displayName,
  notSignedInHint,
  onCancel,
  onConfirm,
  canChangePartner,
  locked,
}: TeamRowProps) {
  const [changing, setChanging] = useState(false)
  const shownConfirmed = entry.confirmed || locked
  const partnerLine = entry.confirmed
    ? `${partnerName} accepted`
    : locked
      ? partnerName
      : `Waiting for ${partnerName} to accept`

  return (
    <ListRow>
      <div className="flex items-center gap-2">
        <RankMarker rank={rank} kind={entry.status === 'waitlist' ? 'waitlist' : 'position'} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-lob-dark truncate">{label}</p>
          <p className={`text-xs ${shownConfirmed ? 'text-lob-success' : 'text-lob-warning'}`}>
            {partnerLine}
          </p>
          {notSignedInHint && <p className="text-xs text-lob-warning">{notSignedInHint}</p>}
          {newcomerNames.map((name) => (
            <span key={name} className="flex items-center gap-1 min-w-0">
              <span className="caption truncate">{name}</span>
              <NewLobsterBadge />
            </span>
          ))}
        </div>
        <PaymentStatusBadge paymentStatus={entry.captain.paymentStatus} />
        {onConfirm && (
          <Button variant="neutral" size="sm" onClick={onConfirm}>
            Confirm
          </Button>
        )}
        {onCancel && (
          <IconButton onClick={onCancel} aria-label="Cancel team" variant="destructive" size="sm">
            <X />
          </IconButton>
        )}
      </div>
      {!canChangePartner ? null : changing ? (
        <ChangePartnerPanel
          tournamentId={tournamentId}
          teamId={entry.team.id}
          candidates={candidates}
          onBehalfOf={label}
          displayName={displayName}
          onClose={() => setChanging(false)}
        />
      ) : (
        <TextButton onClick={() => setChanging(true)}>Change partner</TextButton>
      )}
    </ListRow>
  )
}
