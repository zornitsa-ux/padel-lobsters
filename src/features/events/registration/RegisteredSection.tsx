import { useState } from 'react'
import { ArrowRightLeft, CheckCircle, Clock, X } from 'lucide-react'
import type { Player } from '../../../lib/normalise'
import ReplacePanel from './ReplacePanel'
import { Badge } from '../../../components/ui/Badge'
import { TextButton } from '../../../components/ui/TextButton'
import PaymentStatusBadge from './PaymentStatusBadge'
import Avatar from '../../../components/ui/Avatar'
import { PlayerRow } from '../../../components/ui/PlayerRow'
import { IconButton } from '../../../components/ui/IconButton'
import type { NormalisedRegistration } from '../registrationQueries'
import type { NormalisedTransfer } from '../transferQueries'
import type { DisplayName, GetPlayer, TransferShareTarget } from './utils'
import { Button } from '../../../components/ui/Button'
import { OutgoingTransferActions } from '../TransferActions'
import { AlertBox } from '../../../components/ui/AlertBox'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ListCard, ListRow } from '../../../components/ui/ListCard'
import { Section } from '../../../components/ui/Section'
import { RankMarker } from '../../../components/ui/RankMarker'
import { levelText } from '../../../lib/level'
import { firstName } from '../../../lib/playerName'
import { NewLobsterBadge } from '../../profile/NewLobsterBadge'

/** Replace from the lock, for an event that records matches (EV14). */
export interface ReplaceOptions {
  tournamentId: string
  eventName: string
  /** Active members free in every round the player out still has to play. */
  candidatesFor: (playerId: string) => Player[]
  /** Registered players still in an unscored match: the ones Replace is offered for. */
  inUnscoredMatch: ReadonlySet<string>
}

interface RegisteredSectionProps {
  /** At their first event: the New Lobster marker. */
  isNew?: (playerId: string) => boolean
  replace?: ReplaceOptions
  /** From the lock the list is frozen: no cancel or transfer (EV-D12). */
  locked: boolean
  getPlayer: GetPlayer
  registered: NormalisedRegistration[]
  maxPlayers: number
  isAdmin: boolean
  displayName: DisplayName
  onCancelRegistration: (reg: NormalisedRegistration) => void
  /** Pending outgoing transfer per registration owner, keyed by String(playerId). */
  pendingByFromPlayerId: Map<string, NormalisedTransfer>
  /** Transfer id currently being acted on, if any. */
  respondingTo: string | null
  onOpenShareModal: (target: TransferShareTarget) => void
  /** Cancels a transfer started on someone else's registration — uses
   *  admin_cancel_transfer, since the admin isn't the transfer's from_player
   *  and the self-service cancel RPC would reject it. */
  onAdminCancelTransfer: (transferId: string) => void
  onStartTransfer: (reg: NormalisedRegistration) => void
}

export default function RegisteredSection({
  isNew = () => false,
  replace,
  locked,
  getPlayer,
  registered,
  maxPlayers,
  isAdmin,
  displayName,
  onCancelRegistration,
  pendingByFromPlayerId,
  respondingTo,
  onOpenShareModal,
  onAdminCancelTransfer,
  onStartTransfer,
}: RegisteredSectionProps) {
  const [replacingId, setReplacingId] = useState<string | null>(null)

  return (
    <Section
      icon={<CheckCircle className="text-lob-success-solid" />}
      title={`Registered (${registered.length}/${maxPlayers})`}
    >
      {registered.length === 0 && <EmptyState variant="inline" title="No players registered yet" />}

      {isAdmin && registered.length > 0 && (
        <ListCard>
          {registered.map((reg, idx) => {
            const p = getPlayer(reg.playerId)
            if (!p) return null

            return (
              <ListRow key={reg.id}>
                <PlayerRow
                  player={p}
                  prefix={<RankMarker rank={idx + 1} />}
                  name={displayName(p)}
                  subtitle={levelText({ level: p.playtomicLevel, prefix: 'Level' })}
                  trailing={
                    <>
                      {isNew(reg.playerId) && <NewLobsterBadge />}
                      {reg.noShowAt && <Badge tone="warning" label="No-show" />}
                      <PaymentStatusBadge paymentStatus={reg.paymentStatus} />
                      {!locked && (
                        <IconButton
                          onClick={() => onCancelRegistration(reg)}
                          aria-label="Cancel registration"
                          variant="destructive"
                          size="sm"
                        >
                          <X />
                        </IconButton>
                      )}
                    </>
                  }
                />
                {replace?.inUnscoredMatch.has(String(reg.playerId)) &&
                  (replacingId === reg.id ? (
                    <ReplacePanel
                      tournamentId={replace.tournamentId}
                      eventName={replace.eventName}
                      outPlayer={p}
                      candidates={replace.candidatesFor(p.id)}
                      displayName={displayName}
                      onClose={() => setReplacingId(null)}
                    />
                  ) : (
                    <TextButton onClick={() => setReplacingId(reg.id)}>Replace</TextButton>
                  ))}
                <TransferControl
                  pending={pendingByFromPlayerId.get(String(reg.playerId))}
                  locked={locked}
                  getPlayer={getPlayer}
                  respondingTo={respondingTo}
                  onOpenShareModal={onOpenShareModal}
                  onAdminCancelTransfer={onAdminCancelTransfer}
                  onStartTransfer={() => onStartTransfer(reg)}
                />
              </ListRow>
            )
          })}
        </ListCard>
      )}

      {!isAdmin && (
        <div className="grid grid-cols-2 gap-2">
          {registered.map((reg) => {
            const p = getPlayer(reg.playerId)
            if (!p) return null
            return (
              <div
                key={reg.id}
                className="bg-white border border-lob-line-strong rounded-xl px-2 py-1.5 flex items-center gap-2 min-w-0"
              >
                <Avatar player={p} size="sm" />
                <span className="flex-1 min-w-0 space-y-0.5">
                  <span className="block text-xs font-semibold text-lob-dark truncate">
                    {displayName(p)}
                  </span>
                  {isNew(reg.playerId) && <NewLobsterBadge />}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </Section>
  )
}

function TransferControl({
  pending,
  locked,
  getPlayer,
  respondingTo,
  onOpenShareModal,
  onAdminCancelTransfer,
  onStartTransfer,
}: Pick<
  RegisteredSectionProps,
  'getPlayer' | 'respondingTo' | 'onOpenShareModal' | 'onAdminCancelTransfer'
> & {
  pending: NormalisedTransfer | undefined
  locked: boolean
  onStartTransfer: () => void
}) {
  if (pending) {
    const recipient = getPlayer(pending.toPlayerId)
    const recipientFirst = firstName({ name: recipient?.name, fallback: 'them' })
    return (
      <AlertBox
        variant="warning"
        size="sm"
        icon={<Clock />}
        actions={
          recipient && (
            <OutgoingTransferActions
              onResend={
                locked
                  ? undefined
                  : () => onOpenShareModal({ transferId: pending.id, toPlayer: recipient })
              }
              onCancel={() => onAdminCancelTransfer(pending.id)}
              busy={respondingTo === pending.id}
            />
          )
        }
      >
        <strong>Pending transfer</strong> to {recipientFirst} — awaiting acceptance.
      </AlertBox>
    )
  }

  // A pending offer stays visible after the lock so it can be cancelled; no
  // new one starts.
  if (locked) return null

  // A registration that arrived via a transfer can still be
  // transferred onward — payment_status stays 'transferred' as a
  // record of how the player got in, not a lock on the spot.
  return (
    <Button
      variant="neutral"
      size="sm"
      fullWidth
      icon={<ArrowRightLeft />}
      onClick={onStartTransfer}
    >
      Transfer spot to another player
    </Button>
  )
}
