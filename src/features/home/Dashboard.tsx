import React, { lazy, Suspense, useMemo, useState, useEffect, useCallback } from 'react'
import { useApp } from '../../context/useApp'
import { useSettings } from '../settings/useSettings'
import { useTournaments } from '../events/useTournaments'
import { useTransfers, useTransferActions } from '../events/useTransfers'
import { useMembers, usePlayers } from '../players/usePlayers'
import { useEventIdsPlayedIn, useRecentMatches } from '../events/useMatches'
import { attendanceStreak } from '../events/eventParticipants'
import { useAllRegistrations } from '../events/useRegistrations'
import DEFAULT_TIPS from '../../data/padelTips'
import { AlertBox } from '../../components/ui/AlertBox'
import { useConfirm } from '../../lib/confirmBus'
import { mark } from '../../lib/perfMarks'
import { getGreeting } from './greetings'
import useGreetingName from './useGreetingName'
import useCountdown from './useCountdown'
import Greeting from './Greeting'
import TransferOfferBanners from './TransferOfferBanners'
import CountdownClock from './CountdownClock'
import TipOfTheDay from './TipOfTheDay'
import NextEventCard from './NextEventCard'
import RecentlyCompletedBanners from './RecentlyCompletedBanners'
import AdminAlerts from './AdminAlerts'
import AddEmailCard from './AddEmailCard'
import LobsterWayLink from '../../components/LobsterWayLink'
import { LeagueDashboardCard } from '../league/ui/LeagueDashboardCard'
import type { Player, NormalisedTournament } from '../../lib/normalise'
import type { NormalisedMatch } from '../events/matchQueries'
import type { NormalisedRegistration } from '../events/registrationQueries'
import type { NormalisedTransfer } from '../events/transferQueries'
import { isOfferOpen } from '../events/transferStatus'
import { eventTimeGroup, isEventFinished } from '../events/eventPhase'
import { countdownTarget, formatHomeDate, tipOfTheDay, upcomingEvents } from './homeHelpers'
import { useTeamResultsByEvent } from '../events/kingOfCourt/useTeamResultsByEvent'
import MyKingOfCourtLine from '../events/kingOfCourt/MyKingOfCourtLine'
import { isKingOfTheCourt } from '../events/eventFormat'
import { owesPayment } from '../events/paymentStatus'
import { respondFailureMessage } from '../events/transferStatus'
import LevellingCard from '../levelling/LevellingCard'
import QuestionsCard from '../levelling/QuestionsCard'
import { useNeedsLevelling, useQuestionsPrompt } from '../levelling/useMyLevelling'

// Only mounts after the player taps "share" on an outgoing transfer offer.
const TransferPendingModal = lazy(() => import('../../components/TransferPendingModal'))
const DeletionFollowups = lazy(() => import('./DeletionFollowups'))

interface DashboardProps {
  onNavigate: (page: string, payload?: NormalisedTournament) => void
}

interface TransferShare {
  transferId: string
  toPlayer: Player | undefined
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const confirm = useConfirm()
  const { session, sessionSettled, isAdmin } = useApp()
  const {
    data: tournaments = [],
    isSuccess: tournamentsLoaded,
    isPending: tournamentsPending,
    isError: tournamentsError,
  } = useTournaments()
  const { data: transfers = [], isError: transfersError } = useTransfers()
  const { respondToTransfer, cancelTransfer } = useTransferActions({ session })
  const { data: settings, isError: settingsError } = useSettings()
  const { data: players = [], isPending: playersPending, isError: playersError } = usePlayers()
  const { data: members = [] } = useMembers()
  // Only the recently-completed banners read matches, and only for events
  // inside their 48h window — the all-time set is ~110KB the home screen has
  // no use for.
  const { data: matches = [], isError: matchesError } = useRecentMatches()
  const {
    data: registrations = [],
    isSuccess: registrationsLoaded,
    isPending: registrationsPending,
    isError: registrationsError,
  } = useAllRegistrations()

  // A failed read renders as an empty list/undefined, which looks identical
  // to "genuinely nothing there" (e.g. NextEventCard's "No upcoming events"
  // empty state). One combined banner is enough to tell the player the page
  // is missing data rather than reflecting reality — the rest of the
  // dashboard still renders with whatever partial data did load.
  const hasLoadError =
    tournamentsError ||
    transfersError ||
    settingsError ||
    playersError ||
    matchesError ||
    registrationsError

  const getTournamentMatches = useCallback(
    (id: string): NormalisedMatch[] => matches.filter((m) => m.tournamentId === id),
    [matches],
  )
  const getTournamentRegistrations = useCallback(
    (id: string): NormalisedRegistration[] => registrations.filter((r) => r.tournamentId === id),
    [registrations],
  )
  const claimedId = session?.user?.id ?? null
  const { needsLevelling } = useNeedsLevelling()
  const questionsPrompt = useQuestionsPrompt()

  // Pending-transfer state surfaced on the home screen so the player
  // sees their open offers right after reload — even before drilling
  // into a tournament. Sourced from the eagerly-loaded transfers
  // slice in AppContext, so it survives page reloads.
  const openOffer = (transfer: NormalisedTransfer) => isOfferOpen({ transfer, tournaments })
  const myIncomingTransfers = transfers.filter(
    (t) => openOffer(t) && claimedId && String(t.toPlayerId) === String(claimedId),
  )
  const myOutgoingTransfers = transfers.filter(
    (t) => openOffer(t) && claimedId && String(t.fromPlayerId) === String(claimedId),
  )
  const [transferShare, setTransferShare] = useState<TransferShare | null>(null)
  const [transferBusy, setTransferBusy] = useState<string | null>(null)
  const handleIncomingResponse = async (xfer: NormalisedTransfer, accept: boolean) => {
    setTransferBusy(xfer.id)
    const r = await respondToTransfer(xfer.id, accept)
    setTransferBusy(null)
    if (!r.ok) alert(respondFailureMessage({ status: r.status }))
  }
  const handleOutgoingCancel = async (xfer: NormalisedTransfer) => {
    if (
      !(await confirm({
        message: 'Cancel the transfer offer? Your spot stays registered to you.',
        destructive: true,
      }))
    )
      return
    setTransferBusy(xfer.id)
    const r = await cancelTransfer(xfer.id)
    setTransferBusy(null)
    if (!r.ok) alert(respondFailureMessage({ status: r.status }))
  }
  const handleOutgoingShare = (xfer: NormalisedTransfer, toPlayer: Player | undefined) => {
    setTransferShare({ transferId: xfer.id, toPlayer })
  }

  const claimedPlayer = claimedId ? players.find((p) => p.id === claimedId) : null

  // Recently completed tournaments. The window must stay inside
  // RECENT_MATCH_WINDOW_DAYS, or a banner renders with no matches to score.
  const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000
  const completedAtMs = (t: NormalisedTournament) =>
    new Date(t.date || t.completedAt || 0).getTime()
  const recentlyCompleted = tournaments
    .filter((t) => {
      // A rated event celebrates once its ratings are applied, as before: its
      // standings are only partial until then (event-system EV3).
      if (eventTimeGroup({ tournament: t }) !== 'finished') return false
      const refDate = t.date || t.completedAt
      if (!refDate) return false
      return Date.now() - new Date(refDate).getTime() < TWO_DAYS_MS
    })
    .sort((a, b) => completedAtMs(b) - completedAtMs(a))
  const recentTeamResults = useTeamResultsByEvent({
    tournaments: recentlyCompleted,
    registrations,
    enabled: claimedId != null,
  })

  const upcoming = upcomingEvents({ events: tournaments })[0]

  // Memoised: the King of the Court line derives its whole view model from it.
  const regs = useMemo(
    () => (upcoming ? getTournamentRegistrations(upcoming.id) : []),
    [upcoming, getTournamentRegistrations],
  )
  const unpaid = regs.filter((r) => r.status === 'registered' && owesPayment(r.paymentStatus))

  const isRegistered =
    upcoming && claimedId
      ? regs.some((r) => r.playerId === claimedId && r.status === 'registered')
      : false

  const countdown = useCountdown(countdownTarget({ events: tournaments }))

  // Attendance streak (C-15), shown in CountdownClock as a motivational nudge.
  // No streak until the events played in have loaded, rather than a low one.
  const playedIn = useEventIdsPlayedIn(claimedId)
  const myStreak = useMemo(() => {
    if (!claimedId || !playedIn.isSuccess) return 0
    return attendanceStreak({
      playerId: claimedId,
      finishedEvents: tournaments.filter((t) => isEventFinished({ tournament: t })),
      registrations,
      playedIn: new Set(playedIn.data),
    })
  }, [claimedId, tournaments, registrations, playedIn.isSuccess, playedIn.data])

  // Members only: signed-out visitors get GuestHome. The name comes from the
  // roster, which lands after the session does. Rather than greet a placeholder
  // and swap (see useGreetingName), reuse the name cached from the last visit,
  // and if there isn't one, hold the greeting until the roster resolves.
  const greetingName = useGreetingName({ playerId: claimedId, name: claimedPlayer?.name })
  const nameStillLoading = !sessionSettled || (!!claimedId && !greetingName && playersPending)
  const [greetHello, greetSub] = getGreeting(greetingName || (isAdmin ? 'Admin' : null))

  // Marks are first-call-wins, so both conditions have to mean "settled", not
  // "nothing loaded yet": before the session resolves claimedId is null, and an
  // empty list is a legitimate loaded state.
  const greetingReady = sessionSettled && !nameStillLoading
  const homeDataReady = tournamentsLoaded && registrationsLoaded
  useEffect(() => {
    if (greetingReady) mark('greeting')
    if (homeDataReady) mark('home-data')
  }, [greetingReady, homeDataReady])

  const tips =
    settings?.padelTips && settings.padelTips.length > 0 ? settings.padelTips : DEFAULT_TIPS
  const todayTip = useMemo(() => tipOfTheDay({ tips }), [tips])

  return (
    <div className="-mx-4">
      <div className="px-4 pt-4 space-y-5">
        <Greeting hello={greetHello} sub={greetSub} loading={nameStillLoading} />

        {hasLoadError && (
          <AlertBox variant="error">
            Some dashboard data couldn&apos;t load. Pull to refresh or try again in a moment.
          </AlertBox>
        )}

        <AddEmailCard />

        <TransferOfferBanners
          incomingTransfers={myIncomingTransfers}
          outgoingTransfers={myOutgoingTransfers}
          players={players}
          tournaments={tournaments}
          transferBusy={transferBusy}
          onIncomingResponse={handleIncomingResponse}
          onOutgoingCancel={handleOutgoingCancel}
          onOutgoingShare={handleOutgoingShare}
        />
        {transferShare && (
          <Suspense fallback={null}>
            <TransferPendingModal
              transferId={transferShare.transferId}
              toPlayer={transferShare.toPlayer}
              onClose={() => setTransferShare(null)}
              onCancel={() => setTransferShare(null)}
            />
          </Suspense>
        )}

        <CountdownClock countdown={countdown} streak={myStreak} loading={tournamentsPending} />

        <TipOfTheDay tip={todayTip} />

        <LeagueDashboardCard myPlayerId={claimedId} />

        {needsLevelling && <LevellingCard place="home" />}
        {questionsPrompt.open && <QuestionsCard onDismiss={questionsPrompt.dismiss} />}

        <NextEventCard
          upcoming={upcoming}
          isAdmin={isAdmin}
          claimedId={claimedId}
          isRegistered={isRegistered}
          loading={tournamentsPending}
          registrationsPending={registrationsPending}
          registeredCount={
            registrationsPending ? undefined : regs.filter((r) => r.status === 'registered').length
          }
          onNavigate={onNavigate}
          formatDate={formatHomeDate}
          kingOfCourtLine={
            upcoming &&
            claimedId &&
            isKingOfTheCourt(upcoming) && (
              <MyKingOfCourtLine tournament={upcoming} registrations={regs} playerId={claimedId} />
            )
          }
        />

        <RecentlyCompletedBanners
          recentlyCompleted={recentlyCompleted}
          getTournamentMatches={getTournamentMatches}
          getTournamentRegistrations={getTournamentRegistrations}
          players={players}
          teamResults={recentTeamResults.isPending ? null : recentTeamResults.byEvent}
          isAdmin={isAdmin}
          onNavigate={onNavigate}
        />

        <AdminAlerts
          isAdmin={isAdmin}
          unpaid={unpaid}
          upcomingEvent={upcoming}
          players={members}
          onNavigate={onNavigate}
        />

        {isAdmin && (
          <Suspense fallback={null}>
            <DeletionFollowups />
          </Suspense>
        )}

        <LobsterWayLink />
      </div>
    </div>
  )
}
