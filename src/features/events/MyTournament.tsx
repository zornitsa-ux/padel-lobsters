import { useMemo, useState, type ReactNode } from 'react'
import { CheckCircle, Trophy, UserRoundX } from 'lucide-react'
import { useApp } from '../../context/useApp'
import { useRegistrations, useRegistrationActions } from './useRegistrations'
import { useMatches } from './useMatches'
import { usePlayers } from '../players/usePlayers'
import { useEventPhase } from './useEventPhase'
import { useTournamentSync } from './useTournamentSync'
import { hasLiveScores, isKingOfTheCourt } from './eventFormat'
import { drawsEachRound, recordsMatches, showsStandingsLive } from './presets'
import { resultsWithheld } from './resultsPhase'
import { splitRegistrationsByStatus, computePaymentConfig } from './registration/utils'
import { SignInPrompt } from '../../components/ui/SignInPrompt'
import MyRounds from './MyRounds'
import { useSelfRegister } from './registration/useSelfRegister'
import PayPrompt from './registration/PayPrompt'
import MyTeamRegistration from './registration/team/MyTeamRegistration'
import RegistrationClosedNotice from './registration/RegistrationClosedNotice'
import { eligiblePlayers, findMyEntry } from './registration/team/teamHelpers'
import { useTeamEntries } from './teams/useTeams'
import { useMyKingOfCourt } from './kingOfCourt/useKingOfCourtTeams'
import MyStartingCourtCard from './kingOfCourt/MyStartingCourtCard'
import { buildMyTournamentView, myPlacing } from './nextMatch'
import type { EventPhase } from './eventPhase'
import { isEventFinished, isEventLocked } from './eventPhase'
import type { NormalisedTournament } from '../../lib/normalise'
import type { EventNavigate } from './eventHelpers'
import { Button } from '../../components/ui/Button'
import WaitlistNotice from './registration/WaitlistNotice'
import { AlertBox } from '../../components/ui/AlertBox'
import { isSettled, isUnpaid } from './paymentStatus'
import PaymentStatusBadge from './registration/PaymentStatusBadge'
import ShareEventButton from './ShareEventButton'
import LevellingCard from '../levelling/LevellingCard'

type Props = {
  tournament: NormalisedTournament
  onNavigate: EventNavigate
}

export default function MyTournament({ tournament, onNavigate }: Props) {
  const { session, isAdmin } = useApp()
  const claimedId = session?.user?.id ?? null

  const { data: registrations = [] } = useRegistrations(tournament.id)
  const { data: matches = [] } = useMatches(tournament.id)
  const { data: players = [] } = usePlayers()
  const { updateRegistration } = useRegistrationActions()

  const { phase } = useEventPhase(tournament)
  const withheld = resultsWithheld({ tournament, isAdmin })

  // Scores land here without a refresh: peers' score deltas merge into the match
  // cache and a schedule rewrite refetches it. Broadcast-only, so this adds no
  // database load however many players hold the tab open — but it does make /me
  // the widest subscriber on the channel. See ARCHITECTURE.md "Live-update
  // scope". Same gate as Schedule and Scores.
  useTournamentSync({
    tournamentId: tournament.id,
    enabled: claimedId != null && hasLiveScores(tournament),
  })

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const getPlayer = (id: string | null | undefined) => (id ? playerById.get(id) : undefined)

  const teamEvent = tournament.entryMode === 'team'
  const { entries } = useTeamEntries({
    tournamentId: tournament.id,
    registrations,
    enabled: teamEvent && claimedId != null,
  })
  const myEntry = findMyEntry({ entries, playerId: claimedId })
  const kingOfCourt = isKingOfTheCourt(tournament)
  const kotc = useMyKingOfCourt({
    tournament,
    registrations,
    playerId: claimedId,
    enabled: kingOfCourt && claimedId != null,
  })
  const candidates = useMemo(
    () => eligiblePlayers({ players, regs: registrations, excludeIds: [claimedId] }),
    [players, registrations, claimedId],
  )

  const finished = isEventFinished({ tournament })
  const drawnEachRound = drawsEachRound(tournament)
  const view = useMemo(
    () =>
      buildMyTournamentView({
        registrations,
        matches,
        playerId: claimedId,
        drawsEachRound: drawnEachRound,
        finished,
      }),
    [registrations, matches, claimedId, drawnEachRound, finished],
  )

  const { registered, waitlisted } = useMemo(
    () => splitRegistrationsByStatus(registrations),
    [registrations],
  )
  const { hasTikkie, costPerEntry } = useMemo(() => computePaymentConfig(tournament), [tournament])
  const isEventFull = registered.length >= (tournament.maxPlayers || 16)

  // King of the Court's saved standings are public at once (D-026).
  const placing = useMemo(() => {
    if (kingOfCourt) return kotc.placing
    if (withheld || !claimedId || !recordsMatches(tournament)) return null
    return myPlacing({
      tournamentId: tournament.id,
      format: tournament.format,
      matches,
      playerId: claimedId,
      registrations,
    })
  }, [kingOfCourt, kotc.placing, withheld, claimedId, tournament, matches, registrations])

  const [tikkieClicked, setTikkieClicked] = useState(false)
  const [declaring, setDeclaring] = useState(false)

  const selfRegister = useSelfRegister({
    tournamentId: tournament.id,
    playerId: claimedId,
  })

  const handleTikkieClick = () => {
    setTikkieClicked(true)
    const reg = view.registration.registration
    if (!reg || (reg.paymentStatus && reg.paymentStatus !== 'unpaid')) return
    void updateRegistration(
      reg.id,
      { paymentStatus: 'tikkied', paymentMethod: 'tikkie' },
      tournament.id,
    )
  }

  const handleSelfDeclare = async () => {
    const reg = view.registration.registration
    if (!reg) return
    setDeclaring(true)
    try {
      await updateRegistration(
        reg.id,
        { paymentStatus: 'pending_confirmation', paymentMethod: 'tikkie' },
        tournament.id,
      )
    } finally {
      setDeclaring(false)
    }
  }

  if (!claimedId) {
    return <SignInPrompt title="Sign in to see your tournament" />
  }

  const captainOwes =
    hasTikkie &&
    myEntry?.status === 'registered' &&
    myEntry.captain.playerId === claimedId &&
    isUnpaid(myEntry.captain.paymentStatus)

  const registrationSection = teamEvent ? (
    <MyTeamRegistration
      key="registration"
      entry={myEntry}
      viewerId={claimedId}
      tournamentId={tournament.id}
      isFinished={finished}
      locked={isEventLocked({ tournament })}
      candidates={candidates}
      getPlayer={getPlayer}
      displayName={(p) => (p.name || '').trim()}
      pay={
        captainOwes
          ? {
              amount: costPerEntry,
              tikkieLink: tournament.tikkieLink,
              tikkieClicked,
              declaring,
              onTikkieClick: handleTikkieClick,
              onSelfDeclare: () => void handleSelfDeclare(),
            }
          : null
      }
      onSignUp={() => onNavigate('registration', tournament)}
    />
  ) : (
    <RegistrationCard
      key="registration"
      registration={view.registration}
      isEventFull={isEventFull}
      waitlistPosition={waitlisted.findIndex((r) => r.playerId === claimedId) + 1 || undefined}
      hasTikkie={hasTikkie}
      costPerEntry={costPerEntry}
      tournament={tournament}
      tikkieClicked={tikkieClicked}
      declaring={declaring}
      registering={selfRegister.registering}
      registerError={selfRegister.error}
      onRegister={() => void selfRegister.register()}
      needsLevelling={selfRegister.needsLevelling}
      onTikkieClick={handleTikkieClick}
      onSelfDeclare={handleSelfDeclare}
    />
  )

  const roundsSection = kingOfCourt
    ? kotc.myTeamId && (
        <MyStartingCourtCard
          key="rounds"
          shown={kotc.shown}
          startingCourt={kotc.startingCourt}
          onSeeAll={() => onNavigate('schedule', tournament)}
        />
      )
    : // Signup only records no play (EV-D9), so a converted event's old matches stay hidden.
      recordsMatches(tournament) && (
        <MyRounds
          key="rounds"
          rounds={view.rounds}
          currentRound={view.currentRound}
          drawsEachRound={drawnEachRound}
          nextRoundUndrawn={view.nextRoundUndrawn}
          getPlayer={getPlayer}
        />
      )

  const placingSection = placing ? (
    <PlacingCard key="placing" placing={placing} label={placingLabel({ kingOfCourt, finished })} />
  ) : null
  // A preset with live standings (Mexicano) shows the placing during the night too.
  const livePlacing = showsStandingsLive(tournament) ? placingSection : null

  const isRegistered = teamEvent
    ? myEntry?.status === 'registered'
    : view.registration.status === 'registered'
  const shareSection = isRegistered ? (
    <ShareEventButton
      key="share"
      event={tournament}
      registeredCount={registered.length}
      variant="full"
    />
  ) : null

  const sectionsByPhase: Record<EventPhase, ReactNode[]> = {
    open: [registrationSection, shareSection],
    set: [registrationSection, shareSection, roundsSection],
    live: [livePlacing, roundsSection, registrationSection],
    sealed: [roundsSection, registrationSection],
    social: [roundsSection, registrationSection],
    revealed: [placingSection, roundsSection, registrationSection],
  }

  return <div className="space-y-4">{sectionsByPhase[phase]}</div>
}

// ── Registration + payment ──────────────────────────────────────────────────

function RegistrationCard({
  registration,
  isEventFull,
  waitlistPosition,
  hasTikkie,
  costPerEntry,
  tournament,
  tikkieClicked,
  declaring,
  registering,
  registerError,
  onRegister,
  needsLevelling,
  onTikkieClick,
  onSelfDeclare,
}: {
  registration: ReturnType<typeof buildMyTournamentView>['registration']
  isEventFull: boolean
  waitlistPosition?: number
  hasTikkie: boolean
  costPerEntry: number
  tournament: NormalisedTournament
  tikkieClicked: boolean
  declaring: boolean
  registering: boolean
  /** Set when the sign-up failed; blank otherwise. */
  registerError?: string
  onRegister: () => void
  needsLevelling: boolean
  onTikkieClick: () => void
  onSelfDeclare: () => void
}) {
  // Once finished there's nothing to join, wait for or re-join (EV-D1); from
  // the lock signups and the waitlist are closed (EV-D12).
  if (registration.status !== 'registered' && isEventFinished({ tournament })) return null
  if (registration.status !== 'registered' && isEventLocked({ tournament })) {
    return <RegistrationClosedNotice />
  }
  if (registration.status === 'waitlisted') {
    return <WaitlistNotice position={waitlistPosition} />
  }

  const signedUp = registration.status !== 'not_registered' && registration.status !== 'cancelled'
  if (needsLevelling && !signedUp) {
    return <LevellingCard place="event" />
  }

  const registerErrorNotice = registerError ? (
    <AlertBox variant="error" size="sm">
      {registerError}
    </AlertBox>
  ) : null

  if (registration.status === 'not_registered') {
    return (
      <RegistrationShell
        status={
          <StatusLine>
            {isEventFull ? 'This event is full.' : "You haven't signed up yet."}
          </StatusLine>
        }
      >
        <Button onClick={onRegister} disabled={registering} fullWidth>
          {registering
            ? 'Signing up…'
            : isEventFull
              ? 'Join the waitlist'
              : 'Register for this event'}
        </Button>
        {registerErrorNotice}
      </RegistrationShell>
    )
  }

  if (registration.status === 'cancelled') {
    return (
      <RegistrationShell
        status={
          <StatusLine icon={<UserRoundX size={14} className="text-lob-muted flex-shrink-0" />}>
            Your registration was cancelled
          </StatusLine>
        }
      >
        <Button onClick={onRegister} disabled={registering} fullWidth>
          {registering ? 'Signing up…' : 'Register again'}
        </Button>
        {registerErrorNotice}
      </RegistrationShell>
    )
  }

  const ps = registration.paymentStatus
  const registered = (
    <StatusLine icon={<CheckCircle size={14} className="text-lob-success-solid flex-shrink-0" />}>
      You&apos;re registered
    </StatusLine>
  )

  if (isUnpaid(ps) && hasTikkie) {
    return (
      <RegistrationShell status={registered}>
        <PayPrompt
          amount={costPerEntry}
          tikkieLink={tournament.tikkieLink}
          tikkieClicked={tikkieClicked}
          declaring={declaring}
          onTikkieClick={onTikkieClick}
          onSelfDeclare={onSelfDeclare}
        />
      </RegistrationShell>
    )
  }

  if (ps === 'tikkied' || ps === 'pending_confirmation') {
    return (
      <RegistrationShell status={registered}>
        <AlertBox variant="info" size="sm">
          {ps === 'tikkied'
            ? '🔗 Tikkie sent · awaiting admin confirmation'
            : '💬 Payment declared · admin will confirm shortly'}
        </AlertBox>
      </RegistrationShell>
    )
  }

  return (
    <RegistrationShell
      status={registered}
      // The viewer's own settled spot reads Confirmed, also when it came by transfer.
      badge={isSettled(ps) ? <PaymentStatusBadge paymentStatus="paid" /> : undefined}
    />
  )
}

/** The one registration card: a status line, an optional trailing badge, then what to do next. */
function RegistrationShell({
  status,
  badge,
  children,
}: {
  status: ReactNode
  badge?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        {status}
        {badge}
      </div>
      {children}
    </div>
  )
}

function StatusLine({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <span className="text-sm font-semibold text-lob-dark">{children}</span>
    </div>
  )
}

// ── Placing (revealed; live too where standings are live) ─────────────────────

// Final from the scheduled end (EV-D1), so a night that runs past it says final.
function placingLabel({ kingOfCourt, finished }: { kingOfCourt: boolean; finished: boolean }) {
  if (kingOfCourt) return "Your team's final placing"
  return finished ? 'Your final placing this event' : 'Your placing so far'
}

function PlacingCard({
  placing,
  label,
}: {
  placing: { rank: number; total: number }
  label: string
}) {
  return (
    <div className="card-elevated bg-celebrate text-white text-center space-y-1">
      <Trophy size={28} className="mx-auto" />
      <p className="text-2xl font-bold">
        #{placing.rank} <span className="text-base font-medium">of {placing.total}</span>
      </p>
      <p className="text-sm opacity-90">{label}</p>
    </div>
  )
}
