import React, { useEffect, lazy, Suspense } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { EventRouteGuard, AdminEventRouteGuard } from './features/events/EventRouteGuard'
import EventDefaultTabRedirect from './features/events/EventDefaultTabRedirect'
import Layout from './components/Layout'
import { RouteFallback } from './components/ui/RouteFallback'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import Dashboard from './features/home/Dashboard'
import VerificationGate from './components/VerificationGate'
import { mark } from './lib/perfMarks'
import EventShell from './features/events/EventShell'
import { AdminLeagueRouteGuard } from './features/league/manage/AdminLeagueRouteGuard'
import { AdminRouteGuard } from './features/admin/AdminRouteGuard'
import { SITE_PHOTOS_PATH } from './features/site-photos/sitePhotos'
import type { EventNavigate } from './features/events/eventHelpers'
import CommunityShell from './features/community/CommunityShell'
import PartnerOnboardingRedirect from './features/events/invites/PartnerOnboardingRedirect'
import { FINISH_ACCOUNT_PATH, TEAM_INVITES_PATH } from './features/events/invites/inviteRoutes'
import { LEVELLING_PATH } from './features/levelling/levellingRoutes'
import { DESIGN_GALLERY_ENABLED, DESIGN_GALLERY_PATH } from './lib/designGallery'
import { GROUP_SETTINGS_PATH } from './features/settings/settingsHelpers'
import { useApp } from './context/useApp'
import { OWN_PROFILE_PATH, profilePath } from './features/profile/profilePath'
import { GOODBYE_PATH } from './features/account-deletion/accountDeletionRoutes'
import { hasSchedule, runsOscars } from './features/events/presets'
import { APP_SIGN_IN } from './lib/guestHome'

// Code-split every route off the first paint. The app shell (Layout,
// VerificationGate) and the landing (Dashboard) stay
// in the entry chunk; everything below loads on demand the first time its
// route is hit. Each lazy() becomes its own Rollup chunk — see the bundle
// treemap (`npm run build:analyze`) for the split.
const AuthConfirm = lazy(() => import('./components/AuthConfirm'))
const Goodbye = lazy(() => import('./features/account-deletion/Goodbye'))
const PageAnalytics = lazy(() => import('./features/growth/PageAnalytics'))
const Players = lazy(() => import('./features/community/Players'))
const PlayerDetailPage = lazy(() => import('./features/community/PlayerDetailPage'))
const OwnProfilePage = lazy(() => import('./features/profile/OwnProfilePage'))
const Tournament = lazy(() => import('./features/events/Tournament'))
const GuestEvents = lazy(() => import('./features/events/public/GuestEvents'))
const GuestEventShell = lazy(() =>
  import('./features/events/public/GuestEventPage').then((m) => ({ default: m.GuestEventShell })),
)
const GuestEventInfo = lazy(() =>
  import('./features/events/public/GuestEventPage').then((m) => ({ default: m.GuestEventInfo })),
)
const Registration = lazy(() => import('./features/events/Registration'))
const MyTournament = lazy(() => import('./features/events/MyTournament'))
const EventManage = lazy(() => import('./features/events/EventManage'))
const Schedule = lazy(() => import('./features/events/Schedule'))
const Scores = lazy(() => import('./features/events/Scores'))
const Merch = lazy(() => import('./features/merch/Merch'))
const Account = lazy(() => import('./features/settings/Settings'))
const GroupSettings = lazy(() => import('./features/settings/GroupSettingsPage'))
const Game = lazy(() => import('./features/oscars/Game'))
const Admin = lazy(() => import('./features/admin/AdminTools'))
const TeamInvitesPage = lazy(() => import('./features/events/invites/TeamInvitesPage'))
const FinishAccountPage = lazy(() => import('./features/events/invites/FinishAccountPage'))
const LevellingPage = lazy(() => import('./features/levelling/LevellingPage'))
const TransferAccept = lazy(() => import('./components/TransferAccept'))
const LeaguePage = lazy(() => import('./features/league/LeaguePage'))
const LeagueIndexPage = lazy(() => import('./features/league/LeagueIndexPage'))
const SeasonsPage = lazy(() => import('./features/league/SeasonsPage'))
const GroupStageHistoryPage = lazy(() => import('./features/league/GroupStageHistoryPage'))
const LeagueManagePage = lazy(() => import('./features/league/manage/LeagueManagePage'))
const LobsterWay = lazy(() => import('./features/lobster-way/LobsterWay'))
const LobsterWayAdmin = lazy(() => import('./features/lobster-way/admin/LobsterWayAdmin'))
const SitePhotos = lazy(() => import('./features/site-photos/SitePhotosPage'))
// Dev-only gallery; the ternary lets the production build drop the chunk.
const DesignGallery = DESIGN_GALLERY_ENABLED
  ? lazy(() => import('./features/design/DesignGallery'))
  : null

// URL routing — replaces the previous string-state page machine.
//
// Existing components were written against an `onNavigate(page, tournament?)`
// helper. Rather than rewrite every consumer in this commit, route shims
// translate that legacy signature into URL navigation via `useLegacyNavigate`.
// Phase 2 feature refactors will switch each component to call useNavigate
// directly and the adapter can be deleted then.
export default function App() {
  useEffect(() => mark('react-mount'), [])
  // After deleting an account: no app shell, so nothing leads back in.
  if (window.location.pathname.replace(/\/+$/, '') === GOODBYE_PATH)
    return (
      <Suspense fallback={<RouteFallback />}>
        <Goodbye />
      </Suspense>
    )
  return (
    <AppProvider>
      <BrowserRouter>
        <DeepLinkMigrator />
        <PageAnalyticsLoader />
        <PartnerOnboardingRedirect />
        <Layout>
          <RouteErrorBoundary>
            <VerificationGate>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  {/* In production `/` is the site, not the app. Where the app serves it
                      (dev, e2e), a guest sent there from `/home` must not bounce back. */}
                  <Route path="/" element={<Navigate to={APP_SIGN_IN} replace />} />
                  <Route path="/home" element={<HomeRoute />} />
                  <Route path="/auth/confirm" element={<AuthConfirm />} />

                  <Route path="/events" element={<EventsRoute />} />
                  <Route path="/events/:id" element={<EventShellRoute />}>
                    <Route index element={<EventIndexRoute />} />
                    <Route path="info" element={<EventDetailRoute />} />
                    <Route path="me" element={<EventMeRoute />} />
                    <Route path="schedule" element={<EventScheduleRoute />} />
                    <Route path="results" element={<EventScoresRoute />} />
                    <Route path="scores" element={<Navigate to="../results" replace />} />
                    <Route path="oscars" element={<EventOscarsRoute />} />
                    <Route path="manage" element={<EventManageRoute />} />
                    <Route path="join" element={<Navigate to="../info" replace />} />
                  </Route>

                  <Route path="/community" element={<CommunityShell />}>
                    <Route index element={<Players />} />
                    <Route path="shop" element={<MerchRoute />} />
                  </Route>

                  <Route path="/community/:id" element={<PlayerDetailRoute />} />
                  <Route path="/merch" element={<Navigate to="/community/shop" replace />} />
                  <Route path="/admin" element={<AdminRoute />} />
                  <Route path="/account" element={<AccountRoute />} />
                  <Route path={OWN_PROFILE_PATH} element={<OwnProfilePage />} />
                  <Route
                    path={GROUP_SETTINGS_PATH}
                    element={
                      <AdminRouteGuard redirectTo="/account">
                        <GroupSettings />
                      </AdminRouteGuard>
                    }
                  />
                  <Route path="/lobster-way" element={<LobsterWay />} />
                  <Route
                    path="/admin/lobster-way"
                    element={
                      <AdminRouteGuard redirectTo="/lobster-way">
                        <LobsterWayAdmin />
                      </AdminRouteGuard>
                    }
                  />
                  <Route
                    path={SITE_PHOTOS_PATH}
                    element={
                      <AdminRouteGuard redirectTo="/account">
                        <SitePhotos />
                      </AdminRouteGuard>
                    }
                  />
                  <Route path="/settings" element={<Navigate to="/account" replace />} />
                  <Route path="/history" element={<Navigate to="/events" replace />} />
                  <Route path="/transfer/:id" element={<TransferRoute />} />
                  <Route path={TEAM_INVITES_PATH} element={<TeamInvitesPage />} />
                  <Route path={FINISH_ACCOUNT_PATH} element={<FinishAccountPage />} />
                  <Route path={LEVELLING_PATH} element={<LevellingPage />} />
                  <Route path="/league" element={<LeagueIndexPage />} />
                  <Route path="/league/seasons" element={<SeasonsPage />} />
                  <Route path="/league/:id" element={<LeaguePage />} />
                  <Route path="/league/:id/group-stage" element={<GroupStageHistoryPage />} />
                  <Route
                    path="/league/:id/manage"
                    element={
                      <AdminLeagueRouteGuard>
                        <LeagueManagePage />
                      </AdminLeagueRouteGuard>
                    }
                  />

                  {DesignGallery && (
                    <Route path={DESIGN_GALLERY_PATH} element={<DesignGallery />} />
                  )}

                  <Route path="*" element={<Navigate to="/home" replace />} />
                </Routes>
              </Suspense>
            </VerificationGate>
          </RouteErrorBoundary>
        </Layout>
      </BrowserRouter>
    </AppProvider>
  )
}

// Keeps the header and nav up when a route throws, and clears on navigation.
function RouteErrorBoundary({ children }: { children: React.ReactNode }) {
  const { pathname, search } = useLocation()
  return <ErrorBoundary resetKey={pathname + search}>{children}</ErrorBoundary>
}

// Translate the legacy onNavigate(page, tournament?) signature to URL
// navigation. Existing components keep working without internal changes.
function useLegacyNavigate(): EventNavigate {
  const navigate = useNavigate()
  const { session } = useApp()
  return (page, payload) => {
    const t = payload && typeof payload === 'object' ? payload : null
    switch (page) {
      case 'home':
      case 'dashboard':
        return navigate('/home')
      case 'tournament':
        return navigate('/events')
      case 'registration':
        return t?.id ? navigate(`/events/${t.id}/info`) : navigate('/events')
      case 'me':
        return t?.id ? navigate(`/events/${t.id}/me`) : navigate('/events')
      case 'schedule':
        return t?.id ? navigate(`/events/${t.id}/schedule`) : navigate('/events')
      case 'scores':
        return t?.id ? navigate(`/events/${t.id}/results`) : navigate('/events')
      // Payments, raffle and eligibility are sections of /manage now, not
      // routes of their own — navigate straight there rather than via a hop.
      case 'payments':
        return t?.id ? navigate(`/events/${t.id}/manage?section=payments`) : navigate('/events')
      case 'game':
        return t?.id ? navigate(`/events/${t.id}/oscars`) : navigate('/events')
      case 'raffle':
        return t?.id ? navigate(`/events/${t.id}/manage?section=raffle`) : navigate('/events')
      case 'eligibility':
        return t?.id ? navigate(`/events/${t.id}/manage?section=eligibility`) : navigate('/events')
      case 'players':
        if (t?.focusPlayerId)
          return navigate(profilePath({ playerId: t.focusPlayerId, ownId: session?.user?.id }))
        return navigate('/community')
      case 'merch':
        return navigate('/community/shop')
      case 'admin':
        return navigate('/admin')
      case 'merch-orders':
        return navigate('/community/shop?tab=orders')
      case 'history':
        return navigate('/events')
      case 'settings':
        return navigate('/account')
      case 'lobster-way-admin':
        return navigate('/admin/lobster-way')
      case 'league':
        return navigate('/league')
      default:
        return navigate('/home')
    }
  }
}

function HomeRoute() {
  const onNavigate = useLegacyNavigate()
  return <Dashboard onNavigate={onNavigate} />
}

// The events list and an event's info page are public (authPaths). Signed out
// gets the guest pages, which never read registrations or player data. Keyed
// on the session, not the role: a fresh session's role lands a moment later.
function useIsGuest() {
  return !useApp().session
}

function EventsRoute() {
  const onNavigate = useLegacyNavigate()
  const isGuest = useIsGuest()
  if (isGuest) return <GuestEvents />
  return <Tournament onNavigate={onNavigate} />
}

function EventShellRoute() {
  const isGuest = useIsGuest()
  if (isGuest) return <GuestEventShell />
  return <EventRouteGuard>{(tournament) => <EventShell tournament={tournament} />}</EventRouteGuard>
}

function EventIndexRoute() {
  const isGuest = useIsGuest()
  if (isGuest) return <Navigate to="info" replace />
  return (
    <EventRouteGuard>
      {(tournament) => <EventDefaultTabRedirect tournament={tournament} />}
    </EventRouteGuard>
  )
}

function EventDetailRoute() {
  const onNavigate = useLegacyNavigate()
  const isGuest = useIsGuest()
  if (isGuest) return <GuestEventInfo />
  return (
    <EventRouteGuard>
      {(tournament) => <Registration tournament={tournament} onNavigate={onNavigate} />}
    </EventRouteGuard>
  )
}

function EventMeRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <EventRouteGuard>
      {(tournament) => <MyTournament tournament={tournament} onNavigate={onNavigate} />}
    </EventRouteGuard>
  )
}

function EventScheduleRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <EventRouteGuard>
      {(tournament) =>
        hasSchedule(tournament) ? (
          <Schedule tournament={tournament} onNavigate={onNavigate} />
        ) : (
          <Navigate to="../info" replace />
        )
      }
    </EventRouteGuard>
  )
}

function EventScoresRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <EventRouteGuard>
      {(tournament) => <Scores tournament={tournament} onNavigate={onNavigate} />}
    </EventRouteGuard>
  )
}

function EventOscarsRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <EventRouteGuard>
      {(tournament) =>
        runsOscars(tournament) ? (
          <Game tournament={tournament} onNavigate={onNavigate} />
        ) : (
          <Navigate to="../info" replace />
        )
      }
    </EventRouteGuard>
  )
}

function EventManageRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <AdminEventRouteGuard>
      {(tournament) => <EventManage tournament={tournament} onNavigate={onNavigate} />}
    </AdminEventRouteGuard>
  )
}

function PlayerDetailRoute() {
  const { id = '' } = useParams()
  return <PlayerDetailPage key={id} playerId={id} />
}

function MerchRoute() {
  const [searchParams] = useSearchParams()
  const tab = searchParams.get('tab')
  const onNavigate = useLegacyNavigate()
  return <Merch initialTab={tab} onNavigate={onNavigate} />
}

function AccountRoute() {
  return <Account />
}

function AdminRoute() {
  const onNavigate = useLegacyNavigate()
  return (
    <AdminRouteGuard redirectTo="/home">
      <Admin onNavigate={onNavigate} />
    </AdminRouteGuard>
  )
}

function TransferRoute() {
  const { id } = useParams()
  const onNavigate = useLegacyNavigate()
  return <TransferAccept transferId={id} onNavigate={onNavigate} />
}

// Backward compatibility for the original ?event=<id> and ?transfer=<id>
// deep links sent by WhatsApp / calendar share. New share links use the
// /events/:id and /transfer/:id routes directly, but old shared messages
// still land on /?event=… so we redirect them on first paint.
function DeepLinkMigrator() {
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const transferId = params.get('transfer')
    if (transferId) {
      navigate(`/transfer/${transferId}`, { replace: true })
      return
    }
    const eventId = params.get('event')
    if (eventId) {
      navigate(`/events/${eventId}`, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

// G5b and UA1: Vercel Web Analytics, production builds only. Mounted once the session settles,
// so the first view is sorted into signed-out or signed-in; it stays mounted after that.
function PageAnalyticsLoader() {
  const { sessionSettled } = useApp()
  if (!import.meta.env.PROD || !sessionSettled) return null
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <PageAnalytics />
      </Suspense>
    </ErrorBoundary>
  )
}
