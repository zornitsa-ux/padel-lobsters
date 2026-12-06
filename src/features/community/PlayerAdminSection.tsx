import { Pencil, Mail, EyeOff, AlertTriangle } from 'lucide-react'
import { Skeleton } from '../../components/ui/Skeleton'
import { AlertBox } from '../../components/ui/AlertBox'
import { useRevealPii } from './useRevealPii'
import type { CommunityPlayer } from './playersSelectors'
import { useMmRatings } from '../matchmaking/useMatchmaking'
import { ActionRow } from '../../components/ui/ActionRow'
import { Button } from '../../components/ui/Button'
import { TextButton } from '../../components/ui/TextButton'
import { knownLevel } from '../../lib/level'

interface PlayerAdminSectionProps {
  player: CommunityPlayer
  onEdit: (player: CommunityPlayer) => void
  onResendInvite: (player: CommunityPlayer) => void
}

/** The admin's part of a player's page: learned level, contact details, invite, edit. Admins only. */
export default function PlayerAdminSection({
  player: p,
  onEdit,
  onResendInvite,
}: PlayerAdminSectionProps) {
  // Learned level (mm_rating/mm_sigma) is admin-only — it lives behind
  // admin_get_mm_ratings, not players_public, so non-admins never fetch it.
  const { data: mmRatings } = useMmRatings({ enabled: true })
  // Contact details (email/phone) are PII — nothing is fetched until the
  // admin explicitly taps "Show contact details" below.
  const pii = useRevealPii(String(p.id))
  const learned = mmRatings?.[String(p.id)] ?? null
  const playtomic = knownLevel({ level: p.playtomicLevel })
  const learnedDelta = learned && playtomic != null ? learned.mu - playtomic : null

  return (
    <div className="space-y-3">
      {/* Learned level — admin-only (mm_rating/mm_sigma, admin RPC) */}
      {learned && (
        <div className="flex items-center gap-1.5 caption">
          <span className="eyebrow-accent">Learned level</span>
          <span className="font-bold text-lob-slate">{learned.mu.toFixed(2)}</span>
          {learnedDelta != null && (
            <span className={learnedDelta >= 0 ? 'text-lob-success' : 'text-lob-danger'}>
              ({learnedDelta >= 0 ? '+' : ''}
              {learnedDelta.toFixed(2)} vs Playtomic)
            </span>
          )}
          <span className="text-lob-muted-light">·</span>
          <span
            title="Uncertainty in level units — 0.70 is a brand-new player, 0.15 is as confident as the model gets."
            className={
              learned.sigma < 0.3
                ? 'text-lob-success'
                : learned.sigma < 0.5
                  ? 'text-lob-warning'
                  : 'text-lob-muted-light'
            }
          >
            ±{learned.sigma.toFixed(2)}
          </span>
        </div>
      )}

      {/* Admin info — contact details are PII, revealed on demand only. */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="eyebrow">Admin only</p>
          {pii.revealed && !pii.isLoading && (
            <TextButton tone="neutral" icon={<EyeOff size={12} />} onClick={pii.hide}>
              Hide
            </TextButton>
          )}
        </div>

        {!pii.revealed && (
          <Button variant="neutral" size="sm" icon={<Mail />} onClick={pii.reveal}>
            Show contact details
          </Button>
        )}

        {pii.revealed && pii.isLoading && (
          <div className="space-y-1" role="status" aria-live="polite">
            <span className="sr-only">Loading contact details…</span>
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-3 w-28" />
          </div>
        )}

        {pii.revealed && pii.isError && (
          <AlertBox
            variant="warning"
            icon={<AlertTriangle />}
            action={
              <TextButton tone="warning" onClick={() => pii.retry()}>
                Try again
              </TextButton>
            }
          >
            Couldn't load contact details.
          </AlertBox>
        )}

        {pii.revealed && !pii.isLoading && !pii.isError && pii.pii && (
          <>
            {pii.pii.email && <p className="caption">✉ {pii.pii.email}</p>}
            {pii.pii.phone && <p className="caption">📞 {pii.pii.phone}</p>}
            {!pii.pii.email && !pii.pii.phone && (
              <p className="caption italic">No contact details on file.</p>
            )}
          </>
        )}
      </div>

      {/* Sign-in invite — admin only. Players sign in with an emailed code,
      so there is nothing to reset: resending just repeats the invite email. */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="eyebrow mb-0.5">Sign-in invite</p>
          <p className="caption leading-snug">
            Emails the player how to sign in. Contains no password or code.
          </p>
        </div>
        <Button variant="neutral" size="sm" icon={<Mail />} onClick={() => onResendInvite(p)}>
          Resend invite
        </Button>
      </div>

      <div className="pt-1">
        <ActionRow>
          <Button onClick={() => onEdit(p)} variant="secondary" icon={<Pencil />}>
            Edit
          </Button>
        </ActionRow>
      </div>
    </div>
  )
}
