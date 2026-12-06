import { useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { User, UserX } from 'lucide-react'
import { useApp } from '../../context/useApp'
import { usePlayers, usePlayerActions } from '../players/usePlayers'
import { PageHeader } from '../../components/ui/PageHeader'
import { AlertBox } from '../../components/ui/AlertBox'
import { EmptyState } from '../../components/ui/EmptyState'
import { Spinner } from '../../components/ui/Spinner'
import PlayerAdminSection from './PlayerAdminSection'
import PlayerForm from './PlayerForm'
import InviteSentModal from './InviteSentModal'
import { usePlayerEditor } from './usePlayerEditor'
import { useResendInvite } from './useResendInvite'
import { buildFirstNameCount, getDisplayName } from './playersSelectors'
import { isGuestPlayer, isSelectablePlayer } from '../players/playerSelectors'
import type { CommunityPlayer } from './playersSelectors'
import type { InviteSent } from './InviteSentModal'
import { describeInviteError } from '../players/inviteErrors'
import { firstName } from '../../lib/playerName'
import AdminDeleteAccount from '../account-deletion/AdminDeleteAccount'
import { ProfileHeader } from '../profile/ProfileHeader'
import { OthersRecord, YouAndThem } from '../profile/OthersProfileSections'
import { OWN_PROFILE_PATH } from '../profile/profilePath'
import { usePlayerLeagues, usePlayerRecord, useRecordInputs } from '../profile/useProfileRecord'
import { publicRecord, sharedWith } from '../profile/playerRecord'
import { useFirstEventPlayers } from '../profile/firstEventPlayers'

const BACK_LINK = { to: '/community', label: 'Community' }

const eventsCount = ({ events }: { events: number }) =>
  events === 0 ? null : `${events} ${events === 1 ? 'event' : 'events'}`

interface PlayerDetailPageProps {
  playerId: string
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

/** Someone else's profile (profile-revamp DESIGN §3). Your own id goes to your profile. */
export default function PlayerDetailPage({ playerId }: PlayerDetailPageProps) {
  const { session, role, isAdmin } = useApp()
  const { isFirstTimer } = useFirstEventPlayers()
  const { resendInvite } = usePlayerActions({ session, role })
  const { data: players = [], isLoading } = usePlayers()
  const ownId = session?.user?.id ?? null
  const inputs = useRecordInputs()
  const viewer = usePlayerRecord({ inputs, playerId: ownId })
  const { leagues, isPending: leaguesPending } = usePlayerLeagues({ playerId: ownId })
  const { record } = usePlayerRecord({ inputs, playerId })
  const editor = usePlayerEditor({ isAdmin })
  const confirmAndResend = useResendInvite({ resendInvite })
  const [inviteSent, setInviteSent] = useState<InviteSent | null>(null)
  const [error, setError] = useState('')

  const player = players.find((p) => String(p.id) === playerId) ?? null
  const firstNameCount = useMemo(
    () => buildFirstNameCount(players.filter((p) => (p.status || 'active') === 'active')),
    [players],
  )

  const shared = useMemo(
    () =>
      viewer.record
        ? sharedWith({
            otherId: playerId,
            record: viewer.record,
            upcoming: viewer.upcoming,
            leagues,
          })
        : null,
    [playerId, viewer, leagues],
  )
  const recent = useMemo(() => (record ? publicRecord({ record }) : null), [record])

  if (playerId === ownId) return <Navigate to={OWN_PROFILE_PATH} replace />
  // Wait for the record too, so the numbers don't change a moment later.
  const loading = isLoading || inputs.isPending || leaguesPending
  if (loading || !player) {
    return (
      <div className="-mx-4">
        <PageHeader title="Player" backLink={BACK_LINK} />
        <div className="px-4 pt-4">
          {loading ? (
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
        <ProfileHeader
          player={player}
          extra={eventsCount({ events: record?.events.length ?? 0 })}
          isNew={isFirstTimer(player.id)}
        />
        {shared && <YouAndThem shared={shared} />}
        {recent && <OthersRecord record={recent} />}
        {isAdmin && (
          <div className="card">
            <PlayerAdminSection
              player={player}
              onEdit={editor.openEdit}
              onResendInvite={handleResendInvite}
            />
          </div>
        )}
        {isAdmin && <AdminDeleteAccount player={{ id: player.id, name: player.name }} />}
      </div>
      <InviteSentModal inviteSent={inviteSent} onClose={() => setInviteSent(null)} />
      <PlayerForm {...editor.formProps} />
    </div>
  )
}
