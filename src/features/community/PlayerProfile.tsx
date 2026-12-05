import React from 'react'
import { Pencil, Mail, EyeOff, AlertTriangle } from 'lucide-react'
import { Skeleton } from '../../components/ui/Skeleton'
import { AlertBox } from '../../components/ui/AlertBox'
import { useRevealPii } from './useRevealPii'
import {
  buildPlayerStats,
  type DbMatchForStats,
  type TournamentForStats,
} from '../../lib/playerStats'
import { LevelBadge } from '../../components/ui/LevelBadge'
import type { CommunityPlayer } from './playersSelectors'
import { useMmRatings } from '../matchmaking/useMatchmaking'
import type { EventNavigate } from '../events/eventHelpers'
import { ActionRow } from '../../components/ui/ActionRow'
import { Button } from '../../components/ui/Button'
import { TextButton } from '../../components/ui/TextButton'
import { Chip, ChipGroup } from '../../components/ui/Chip'
import { Well } from '../../components/ui/Well'
import { Tag } from '../../components/ui/Tag'
import { hasLevel, knownLevel } from '../../lib/level'

// buildPlayerStats only models { id, date, format } on a tournament, but the chip row
// prefers the event's name when it has one.
interface NamedTournament extends TournamentForStats {
  name?: string | null
}

interface PlayerProfileProps {
  player: CommunityPlayer
  matches: DbMatchForStats[]
  tournaments: NamedTournament[]
  registrations: unknown[]
  isAdmin: boolean
  onNavigate?: EventNavigate
  onEdit: (player: CommunityPlayer) => void
  onResendInvite: (player: CommunityPlayer) => void
}

const positionLabel = ({ position }: { position: string }): string =>
  position === 'left' || position === 'drive'
    ? '👈 Left'
    : position === 'right' || position === 'reves'
      ? '👉 Right'
      : '↔️ Both'

export default function PlayerProfile({
  player: p,
  matches,
  tournaments,
  registrations,
  isAdmin,
  onNavigate,
  onEdit,
  onResendInvite,
}: PlayerProfileProps) {
  // Learned level (mm_rating/mm_sigma) is admin-only — it lives behind
  // admin_get_mm_ratings, not players_public, so non-admins never fetch it.
  const { data: mmRatings } = useMmRatings({ enabled: Boolean(isAdmin) })
  // Contact details (email/phone) are PII — nothing is fetched until the
  // admin explicitly taps "Show contact details" below.
  const pii = useRevealPii(String(p.id))
  const learned = mmRatings?.[String(p.id)] ?? null
  const playtomic = knownLevel({ level: p.playtomicLevel })
  const learnedDelta = learned && playtomic != null ? learned.mu - playtomic : null

  const stats = buildPlayerStats(String(p.id), matches, tournaments, registrations)

  // Rows come straight back out of the `tournaments` prop, so the name the
  // stats type drops is still there.
  const playerTournaments = stats.playerTournaments as NamedTournament[]

  return (
    <div className="space-y-3">
      {/* Match record + tags row */}
      <div className="flex items-center gap-2 flex-wrap">
        {stats.played > 0 && (
          <Tag
            label={`${stats.played} played · ${stats.won}W ${stats.lost}L${
              stats.draws > 0 ? ` ${stats.draws}D` : ''
            } · ${stats.winRate}%`}
          />
        )}
        {p.preferredPosition && <Tag label={positionLabel({ position: p.preferredPosition })} />}
        {p.isLeftHanded && <Tag label="🤚 Lefty" />}
      </div>

      {hasLevel({ level: p.playtomicLevel }) && (
        <div className="flex items-center gap-1.5 caption">
          <span>Playtomic</span>
          <LevelBadge level={p.playtomicLevel} size="sm" />
        </div>
      )}

      {/* Learned level — admin-only (mm_rating/mm_sigma, admin RPC) */}
      {isAdmin && learned && (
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

      {/* Recent form — last 5 matches */}
      {stats.recentForm.length > 0 && (
        <div>
          <p className="eyebrow mb-1.5">Last {stats.recentForm.length}</p>
          <div className="flex gap-1">
            {stats.recentForm.map((r, i) => (
              <span
                key={i}
                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                  r === 'W'
                    ? 'bg-lob-success-soft text-lob-success'
                    : r === 'L'
                      ? 'bg-lob-danger-soft text-lob-danger'
                      : 'bg-lob-line text-lob-muted'
                }`}
              >
                {r}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Detailed match metrics — game points, streaks, averages */}
      {(stats.pointsMatches > 0 || stats.bestWinStreak > 0 || stats.worstLossStreak > 0) && (
        <div>
          <p className="eyebrow mb-1.5">Match Metrics</p>
          <Well>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              {stats.pointsMatches > 0 && (
                <>
                  <div>
                    <span className="eyebrow block">Points for / against</span>
                    <span className="text-lob-slate font-bold">
                      {stats.pointsFor} – {stats.pointsAgainst}
                      <span
                        className={`ml-1 font-normal ${stats.pointDiff >= 0 ? 'text-lob-success' : 'text-lob-danger'}`}
                      >
                        ({stats.pointDiff >= 0 ? '+' : ''}
                        {stats.pointDiff})
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="eyebrow block">Avg per match</span>
                    <span className="text-lob-slate font-bold">
                      {stats.avgPointsFor.toFixed(1)} – {stats.avgPointsAgainst.toFixed(1)}
                    </span>
                  </div>
                </>
              )}
              {stats.bestWinStreak > 0 && (
                <div>
                  <span className="eyebrow block">Best win streak</span>
                  <span className="text-lob-success font-bold">🔥 {stats.bestWinStreak}</span>
                </div>
              )}
              {stats.worstLossStreak > 0 && (
                <div>
                  <span className="eyebrow block">Longest skid</span>
                  <span className="text-lob-danger font-bold">🧊 {stats.worstLossStreak}</span>
                </div>
              )}
            </div>
          </Well>
        </div>
      )}

      {/* Tournament history — clickable */}
      {stats.playerTournaments.length > 0 && (
        <div>
          <p className="eyebrow mb-1.5">Tournaments</p>
          <ChipGroup ariaLabel="Tournaments played">
            {playerTournaments.map((t) => (
              <Chip
                key={t.id}
                onClick={(e) => {
                  e.stopPropagation()
                  onNavigate?.('scores', t)
                }}
              >
                {t.name ||
                  new Date(t.date ?? '').toLocaleDateString('en-GB', {
                    month: 'short',
                    year: '2-digit',
                  })}
              </Chip>
            ))}
          </ChipGroup>
        </div>
      )}

      {/* Admin info — contact details are PII, revealed on demand only. */}
      {isAdmin && (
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
      )}

      {/* Sign-in invite — admin only. Players sign in with an emailed code,
      so there is nothing to reset: resending just repeats the invite email. */}
      {isAdmin && (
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
      )}

      {isAdmin && (
        <div className="pt-1">
          <ActionRow>
            <Button onClick={() => onEdit(p)} variant="secondary" icon={<Pencil />}>
              Edit
            </Button>
          </ActionRow>
        </div>
      )}
    </div>
  )
}
