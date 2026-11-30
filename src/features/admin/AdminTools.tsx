import React, { useMemo, useState } from 'react'
import { useTournaments } from '../events/useTournaments'
import { usePlayers } from '../players/usePlayers'
import { useAllRegistrations } from '../events/useRegistrations'
import { useAllMatches } from '../events/useMatches'
import { useMerchInterests } from '../merch/useMerch'
import { readMerchLastChecked } from '../merch/lastChecked'
import ReviewBreakdownModal from '../community/ReviewBreakdownModal'
import type { ReviewBucket } from '../community/ReviewBreakdownModal'
import { REVIEW_SCENARIOS, corpReview } from '../community/reviewScenarios'
import type { LucideIcon } from 'lucide-react'
import {
  Settings,
  ShoppingBag,
  BarChart3,
  AlertCircle,
  Wallet,
  Wrench,
  Info,
  Trophy,
  ListChecks,
} from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { LinkCardIcon } from '../../components/ui/LinkCard'
import { LinkRow, ListCard } from '../../components/ui/ListCard'
import { Section } from '../../components/ui/Section'
import { plural } from '../../lib/plural'
import AuthReadinessPanel from './AuthReadinessPanel'
import type { EventNavigate } from '../events/eventHelpers'
import { upcomingEvents } from '../home/homeHelpers'
import { GROUP_SETTINGS_PATH } from '../settings/settingsHelpers'
import { useTeamResultsByEvent } from '../events/kingOfCourt/useTeamResultsByEvent'
import { owesPayment } from '../events/paymentStatus'
import { eventsToWrapUp, type EventToWrapUp, type WrapUpTournament } from '../events/eventTodos'
import { todoStepTitle } from '../events/runOfShowSteps'
import { formatOptionLabel } from '../events/eventFormat'
import { formatDayMonth } from '../../lib/tournamentDate'

type AdminToolsProps = {
  onNavigate?: EventNavigate
}

type RowAction = { to: string } | { onClick: () => void }

type ToolCard = {
  id: string
  title: string
  description: string
  icon: LucideIcon
} & RowAction

type AttentionRow = {
  id: string
  title: string
  subtitle?: string
  icon: LucideIcon
} & RowAction

// "26 Jul Americano", then the first open to-do as its run-of-show step.
function wrapUpRow({ tournament, openTodos }: EventToWrapUp<WrapUpTournament>): AttentionRow {
  const date = tournament.date && formatDayMonth({ date: tournament.date })
  return {
    id: `wrap-up-${tournament.id}`,
    title: [date, formatOptionLabel(tournament)].filter(Boolean).join(' '),
    subtitle: openTodos[0] && todoStepTitle(openTodos[0]),
    icon: ListChecks,
    to: `/events/${tournament.id}/manage`,
  }
}

export default function AdminTools({ onNavigate }: AdminToolsProps) {
  const { data: tournaments = [] } = useTournaments()
  const { data: players = [] } = usePlayers()
  const { data: allRegs = [] } = useAllRegistrations()
  const { byEvent: teamResults } = useTeamResultsByEvent({
    tournaments,
    registrations: allRegs,
  })
  const { data: allMatches = [] } = useAllMatches()
  const [showReviewBreakdown, setShowReviewBreakdown] = useState(false)
  const { data: interests = [] } = useMerchInterests()

  // ── Pending-action counts ───────────────────────────────────────────────────
  const nextEvent = useMemo(() => upcomingEvents({ events: tournaments })[0], [tournaments])

  const unpaidForNextEvent = useMemo(() => {
    if (!nextEvent) return 0
    return allRegs.filter(
      (r) =>
        r.tournamentId === nextEvent.id &&
        r.status === 'registered' &&
        owesPayment(r.paymentStatus),
    ).length
  }, [nextEvent, allRegs])

  // Counted off the merch slice's cached rows. The previous head:true count
  // query returned no rows, so reading `data.length` always yielded 0 and the
  // badge never appeared.
  const newOrdersCount = useMemo(() => {
    const lastChecked = readMerchLastChecked()
    return interests.filter((o) => (o.created_at || '') >= lastChecked).length
  }, [interests])

  const attention: AttentionRow[] = [
    ...eventsToWrapUp({ tournaments, matches: allMatches }).map(wrapUpRow),
    ...(unpaidForNextEvent > 0
      ? [
          {
            id: 'unpaid',
            title: `${plural({ count: unpaidForNextEvent, one: 'unpaid registration' })} for next event`,
            icon: Wallet,
            onClick: () => onNavigate?.('payments', nextEvent),
          },
        ]
      : []),
    ...(newOrdersCount > 0
      ? [
          {
            id: 'orders',
            title: plural({ count: newOrdersCount, one: 'new merch order' }),
            icon: ShoppingBag,
            onClick: () => onNavigate?.('merch-orders'),
          },
        ]
      : []),
  ]

  const activePlayers = useMemo(
    () => players.filter((p) => (p.status || 'active') === 'active'),
    [players],
  )

  const reviewBreakdown = useMemo(() => {
    const byScenario = new Map<string, ReviewBucket>()
    REVIEW_SCENARIOS.forEach((s) => {
      byScenario.set(s.id, { id: s.id, label: s.label, players: [], samples: new Map() })
    })
    activePlayers.forEach((p) => {
      const r = corpReview({
        player: p,
        matches: allMatches,
        registrations: allRegs,
        tournaments,
        teamResults,
      })
      let bucket = byScenario.get(r.scenario)
      if (!bucket) {
        bucket = { id: r.scenario, label: r.scenarioLabel, players: [], samples: new Map() }
        byScenario.set(r.scenario, bucket)
      }
      bucket.players.push({ id: p.id, name: p.name })
      const v = bucket.samples.get(r.text)
      if (v) v.count++
      else bucket.samples.set(r.text, { text: r.text, count: 1 })
    })
    return [...byScenario.values()]
      .filter((b) => b.players.length > 0)
      .sort((a, b) => b.players.length - a.players.length)
  }, [activePlayers, allMatches, allRegs, tournaments, teamResults])

  const GENERIC_IDS = new Set(['level-low', 'level-mid', 'level-high', 'level-elite', 'welcome'])
  const genericCount = reviewBreakdown
    .filter((b) => GENERIC_IDS.has(b.id))
    .reduce((n, b) => n + b.players.length, 0)
  const personalisedCount = activePlayers.length - genericCount

  const tools = useMemo<ToolCard[]>(
    () => [
      {
        id: 'review-breakdown',
        title: 'Lobster Review Breakdown',
        description: `${personalisedCount} personalised vs ${genericCount} generic reviews. Inspect scenarios and message variants.`,
        icon: BarChart3,
        onClick: () => setShowReviewBreakdown(true),
      },
      {
        id: 'group-settings',
        title: 'Group Settings',
        description: 'Group name, WhatsApp link, daily padel tips and recent security events.',
        icon: Settings,
        to: GROUP_SETTINGS_PATH,
      },
      {
        id: 'merch',
        title: 'Merch Admin',
        description: 'Manage shop items, order tracking, and tournament prizes.',
        icon: ShoppingBag,
        to: '/community/shop',
      },
      {
        id: 'lobster-way',
        title: 'The Lobster Way',
        description: 'Add, edit, reorder, or remove FAQ categories and questions.',
        icon: Info,
        to: '/admin/lobster-way',
      },
      {
        id: 'league',
        title: 'League',
        description:
          'Teams, scores, brackets and seasons are managed from the Manage button on each league.',
        icon: Trophy,
        to: '/league',
      },
    ],
    [personalisedCount, genericCount],
  )

  return (
    <div className="-mx-4">
      <PageHeader title="Admin" />
      <div className="px-4 pt-4 space-y-4">
        {attention.length > 0 && (
          <Section title="Needs attention" icon={<AlertCircle />}>
            <ListCard>
              {attention.map(({ id, icon: Icon, ...row }) => (
                <LinkRow
                  key={id}
                  {...row}
                  leading={
                    <LinkCardIcon className="bg-lob-warning-light text-lob-warning">
                      <Icon size={16} />
                    </LinkCardIcon>
                  }
                />
              ))}
            </ListCard>
          </Section>
        )}

        <AuthReadinessPanel />

        <Section title="Tools" icon={<Wrench />}>
          <ListCard>
            {tools.map(({ id, title, description, icon: Icon, ...action }) => (
              <LinkRow
                key={id}
                {...action}
                leading={
                  <LinkCardIcon>
                    <Icon size={16} />
                  </LinkCardIcon>
                }
                title={title}
                subtitle={description}
              />
            ))}
          </ListCard>
        </Section>

        {showReviewBreakdown && (
          <ReviewBreakdownModal
            reviewBreakdown={reviewBreakdown}
            onClose={() => setShowReviewBreakdown(false)}
          />
        )}
      </div>
    </div>
  )
}
