import { useMemo, useState } from 'react'
import { User, UserX } from 'lucide-react'
import { useApp } from '../../context/useApp'
import { usePlayers, usePlayerActions } from '../players/usePlayers'
import { useTournaments } from '../events/useTournaments'
import { useAllMatches } from '../events/useMatches'
import { useAllRegistrations } from '../events/useRegistrations'
import { PageHeader } from '../../components/ui/PageHeader'
import { AlertBox } from '../../components/ui/AlertBox'
import { EmptyState } from '../../components/ui/EmptyState'
import { Spinner } from '../../components/ui/Spinner'
import Avatar from '../../components/ui/Avatar'
import { FlagImg } from '../../components/ui/CountryPicker'
import PlayerProfile from './PlayerProfile'
import PlayerForm from './PlayerForm'
import InviteSentModal from './InviteSentModal'
import { corpReview } from './reviewScenarios'
import { useTeamResultsByEvent } from '../events/kingOfCourt/useTeamResultsByEvent'
import { LevelBadge } from '../../components/ui/LevelBadge'
import { usePlayerEditor } from './usePlayerEditor'
import { useResendInvite } from './useResendInvite'
import { buildFirstNameCount, getDisplayName } from './playersSelectors'
import { isGuestPlayer, isSelectablePlayer } from '../players/playerSelectors'
import type { CommunityPlayer } from './playersSelectors'
import type { InviteSent } from './InviteSentModal'
import { describeInviteError } from '../players/inviteErrors'
import type { EventNavigate } from '../events/eventHelpers'
import { hasLevel } from '../../lib/level'
import { firstName } from '../../lib/playerName'
import AdminDeleteAccount from '../account-deletion/AdminDeleteAccount'

const BACK_LINK = { to: '/community', label: 'Community' }

interface PlayerDetailPageProps {
  playerId: string
  onNavigate?: EventNavigate
}

function PlayerHero({
  player,
  review,
}: {
  player: CommunityPlayer
  review: ReturnType<typeof corpReview>
}) {
  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-3">
        <Avatar player={player} size="xl" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-lob-dark flex items-center gap-1.5">
            {player.country && <FlagImg code={player.country} />}
            <span className="truncate">{player.name}</span>
          </p>
          {hasLevel({ level: player.playtomicLevel }) && (
            <div className="mt-1">
              <LevelBadge level={player.playtomicLevel} />
            </div>
          )}
        </div>
      </div>
      <div>
        <p className="eyebrow-accent mb-0.5">Lobster Review</p>
        <p className="caption leading-relaxed">
          {review.hasLabel && (
            <span className="font-bold text-lob-teal">{review.scenarioLabel}</span>
          )}
          {review.hasLabel ? ' — ' : ''}
          {review.body}
        </p>
      </div>
    </div>
  )
}

// Not a member: a deleted account under its anonymised name (account-deletion
// DESIGN §3.3), or a guest (event-system EV13). The name and nothing else.
function NoProfilePage({ name, title }: { name: string; title: string }) {
  return (
    <div className="-mx-4">
      <PageHeader title={name} eyebrow="Community" backLink={BACK_LINK} />
      <div className="px-4 pt-4">
        <EmptyState icon={<UserX />} title={title} />
      </div>
    </div>
  )
}

export default function PlayerDetailPage({ playerId, onNavigate }: PlayerDetailPageProps) {
  const { session, role, isAdmin } = useApp()
  const { resendInvite } = usePlayerActions({ session, role })
  const { data: players = [], isLoading } = usePlayers()
  const { data: tournaments = [] } = useTournaments()
  const { data: matches = [] } = useAllMatches()
  const { data: registrations = [] } = useAllRegistrations()
  const { byEvent: teamResults } = useTeamResultsByEvent({
    tournaments,
    registrations,
    enabled: session != null,
  })
  const editor = usePlayerEditor({ isAdmin })
  const confirmAndResend = useResendInvite({ resendInvite })
  const [inviteSent, setInviteSent] = useState<InviteSent | null>(null)
  const [error, setError] = useState('')

  const player = players.find((p) => String(p.id) === playerId) ?? null
  const firstNameCount = useMemo(
    () => buildFirstNameCount(players.filter((p) => (p.status || 'active') === 'active')),
    [players],
  )

  if (isLoading || !player) {
    return (
      <div className="-mx-4">
        <PageHeader title="Player" backLink={BACK_LINK} />
        <div className="px-4 pt-4">
          {isLoading ? (
            <Spinner />
          ) : (
            <EmptyState icon={<User />} title="This player could not be found." />
          )}
        </div>
      </div>
    )
  }

  if (isGuestPlayer(player))
    return <NoProfilePage name={player.name} title="Guests have no profile." />
  if (!isSelectablePlayer(player))
    return <NoProfilePage name={player.name} title="This account was deleted." />

  const handleResendInvite = async (p: CommunityPlayer) => {
    setError('')
    try {
      const result = await confirmAndResend(p)
      if (!result.sent) return
      setInviteSent({ name: firstName({ name: p.name, fallback: 'Player' }), email: result.email })
    } catch (err) {
      setError(describeInviteError({ error: err, fallback: 'Could not resend the invite.' }))
    }
  }

  const visibleError = error || editor.error
  const review = corpReview({ player, matches, registrations, tournaments, teamResults })

  return (
    <div className="-mx-4">
      <PageHeader
        title={getDisplayName(player.name, firstNameCount)}
        eyebrow="Community"
        backLink={BACK_LINK}
      />
      <div className="px-4 pt-4 space-y-4">
        {visibleError && (
          <AlertBox
            variant="error"
            onDismiss={() => {
              setError('')
              editor.clearError()
            }}
          >
            {visibleError}
          </AlertBox>
        )}
        <PlayerHero player={player} review={review} />
        <div className="card">
          <PlayerProfile
            player={player}
            players={players}
            matches={matches}
            tournaments={tournaments}
            registrations={registrations}
            isAdmin={isAdmin}
            onNavigate={onNavigate}
            onEdit={editor.openEdit}
            onResendInvite={handleResendInvite}
          />
        </div>
        {isAdmin && player.id !== session?.user?.id && (
          <AdminDeleteAccount player={{ id: player.id, name: player.name }} />
        )}
      </div>
      <InviteSentModal inviteSent={inviteSent} onClose={() => setInviteSent(null)} />
      <PlayerForm {...editor.formProps} />
    </div>
  )
}
