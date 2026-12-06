import { useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Pencil } from 'lucide-react'
import { useApp } from '../../context/useApp'
import { PageHeader } from '../../components/ui/PageHeader'
import { Spinner } from '../../components/ui/Spinner'
import { Section } from '../../components/ui/Section'
import { ListCard, LinkRow } from '../../components/ui/ListCard'
import { LinkCard } from '../../components/ui/LinkCard'
import { Button } from '../../components/ui/Button'
import { TextButton } from '../../components/ui/TextButton'
import { Chip, ChipGroup } from '../../components/ui/Chip'
import { StatGrid } from '../../components/ui/StatGrid'
import { StatTile } from '../../components/ui/StatTile'
import Avatar from '../../components/ui/Avatar'
import { buildPlayerStats } from '../../lib/playerStats'
import { DIVISION_LABELS } from '../league/domain/types'
import { isSelectablePlayer } from '../players/playerSelectors'
import { upcomingEvents } from '../home/homeHelpers'
import { PRESETS, addsMatchPointsToStats, type EventPreset } from '../events/presets'
import {
  finishedEventMatches,
  partnerRecords,
  seasonSummary,
  type EventEntry,
  type PlayerRecord,
  type UpcomingEvent,
} from './playerRecord'
import type { LeagueEntry } from './leagueRecord'
import { ProfileHeader } from './ProfileHeader'
import { PeopleList } from './PeopleList'
import { usePlayersById, type PlayersById } from './useProfilePeople'
import { usePlayerLeagues, usePlayerRecord, useRecordInputs } from './useProfileRecord'
import { profilePath } from './profilePath'
import { useFirstEventPlayers } from './firstEventPlayers'
import {
  FORMAT_NAMES,
  eventDay,
  furthestLabel,
  matchCount,
  ordinal,
  resultLabel,
  winLossLabel,
  winRate,
} from './profileText'

const BACK_LINK = { to: '/account', label: 'Account' }
const LATEST = 5
const EDIT_PATH = '/account?edit=profile'

type Entry = EventEntry | LeagueEntry
type Filter = 'all' | EventPreset['id'] | 'league'

const resultsPath = ({ eventId }: { eventId: string }) => `/events/${eventId}/results`
const eventPath = ({ eventId }: { eventId: string }) => `/events/${eventId}/info`

/** Your profile (profile-revamp DESIGN §2): rendered from the session, never from an id. */
export default function OwnProfilePage() {
  const { session } = useApp()
  const ownId = session?.user?.id ?? null
  const inputs = useRecordInputs()
  const { record, upcoming } = usePlayerRecord({ inputs, playerId: ownId })
  const { leagues } = usePlayerLeagues({ playerId: ownId })
  const playersById = usePlayersById({ players: inputs.players })
  const me = ownId ? playersById.get(ownId) : undefined
  const { eventIds } = useFirstEventPlayers()
  const firstEventIds = ownId ? eventIds(ownId) : []

  if (!ownId) return <Navigate to="/account" replace />
  if (inputs.isPending || !record) {
    return (
      <Page>
        <Spinner />
      </Page>
    )
  }
  if (!me) return <Navigate to="/account" replace />

  const events = record.events.length
  return (
    <Page>
      <ProfileHeader
        player={me}
        action={
          <Button variant="secondary" size="sm" icon={<Pencil />} to={EDIT_PATH}>
            Edit
          </Button>
        }
      />
      {events === 0 ? (
        <>
          <Welcome upcoming={upcoming} firstEventIds={firstEventIds} />
          <NextUp upcoming={upcoming} tournaments={inputs.tournaments} />
          <LeagueCard leagues={leagues} playersById={playersById} ownId={ownId} />
        </>
      ) : events === 1 ? (
        <>
          <FirstEvent entry={record.events[0]} playersById={playersById} ownId={ownId} />
          <NextUp upcoming={upcoming} tournaments={inputs.tournaments} />
          <LeagueCard leagues={leagues} playersById={playersById} ownId={ownId} />
        </>
      ) : (
        <>
          <NextUp upcoming={upcoming} tournaments={inputs.tournaments} />
          <LastEvent entry={record.events[0]} playersById={playersById} ownId={ownId} />
          <ThisSeason record={record} />
          <YourEvents events={record.events} leagues={leagues} />
          <LeagueCard leagues={leagues} playersById={playersById} ownId={ownId} />
          <People inputs={inputs} ownId={ownId} playersById={playersById} />
          <YourMatches record={record} />
        </>
      )}
    </Page>
  )
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4">
      <PageHeader title="Your profile" backLink={BACK_LINK} />
      <div className="px-4 pt-4 space-y-6">{children}</div>
    </div>
  )
}

/**
 * A first-timer (C-5) sees their first event's day. A member with nothing
 * booked is asked to join; one booked but not new (a seed rating) sees no line.
 */
function Welcome({
  upcoming,
  firstEventIds,
}: {
  upcoming: UpcomingEvent[]
  firstEventIds: string[]
}) {
  const first = upcoming.find((u) => firstEventIds.includes(u.eventId))
  if (!first && upcoming.length > 0) return null
  return (
    <p className="text-sm text-lob-slate">
      {first
        ? `Welcome to the Lobsters! ${eventDay({ date: first.date })} is your first event.`
        : 'Welcome to the Lobsters! Join an event to start your record.'}
    </p>
  )
}

function NextUp({
  upcoming,
  tournaments,
}: {
  upcoming: UpcomingEvent[]
  tournaments: ReturnType<typeof useRecordInputs>['tournaments']
}) {
  const mine = upcoming[0]
  const open = mine ? null : upcomingEvents({ events: tournaments })[0]
  if (!mine && !open) return null
  return (
    <Section title="Next up">
      {mine ? (
        <LinkCard
          to={eventPath({ eventId: mine.eventId })}
          title={mine.name}
          subtitle={eventDay({ date: mine.date })}
        />
      ) : (
        open && (
          <div className="card flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-lob-dark truncate">{open.name}</p>
              <p className="caption">{eventDay({ date: open.date ?? '' })}</p>
            </div>
            <Button size="sm" to={eventPath({ eventId: open.id })}>
              Join
            </Button>
          </div>
        )
      )}
    </Section>
  )
}

const entryLine = ({ entry }: { entry: EventEntry }) =>
  [
    resultLabel({ result: entry.result }),
    entry.games ? `games ${entry.games.for}–${entry.games.against}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

function LastEvent({
  entry,
  playersById,
  ownId,
}: {
  entry: EventEntry
  playersById: PlayersById
  ownId: string
}) {
  const faces = [...new Set(entry.playedWith.map((p) => p.playerId))].flatMap(
    (id) => playersById.get(id) ?? [],
  )
  return (
    <Section title="Last event" action={<TextButton to={resultsPath(entry)}>Results</TextButton>}>
      <div className="card space-y-3">
        <div>
          <p className="text-sm font-semibold text-lob-dark">{entry.name}</p>
          <p className="caption">{eventDay({ date: entry.date })}</p>
        </div>
        <p className="text-sm text-lob-slate">{entryLine({ entry })}</p>
        {faces.length > 0 && (
          <ul aria-label="You played with" className="flex flex-wrap gap-1.5">
            {faces.map((p) => (
              <li key={p.id}>
                <Link to={profilePath({ playerId: p.id, ownId })} aria-label={p.name}>
                  <Avatar player={p} size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  )
}

function FirstEvent({
  entry,
  playersById,
  ownId,
}: {
  entry: EventEntry
  playersById: PlayersById
  ownId: string
}) {
  return (
    <Section
      title="Your first Lobsters event"
      action={<TextButton to={resultsPath(entry)}>Results</TextButton>}
    >
      <div className="card space-y-1">
        <p className="text-sm font-semibold text-lob-dark">{entry.name}</p>
        <p className="caption">
          {eventDay({ date: entry.date })} · {entryLine({ entry })}
        </p>
      </div>
      <ListCard label="You played with">
        {entry.playedWith.flatMap((p) => {
          const player = playersById.get(p.playerId)
          if (!player) return []
          const as = p.as === 'partner' ? 'Partner' : 'Opponent'
          return (
            <LinkRow
              key={`${p.as}:${p.playerId}`}
              to={profilePath({ playerId: p.playerId, ownId })}
              leading={<Avatar player={player} size="sm" />}
              title={player.name}
              subtitle={
                p.matches > 0 ? `${as} · ${p.matches} ${p.matches === 1 ? 'match' : 'matches'}` : as
              }
            />
          )
        })}
      </ListCard>
    </Section>
  )
}

function ThisSeason({ record }: { record: PlayerRecord }) {
  const year = new Date().getFullYear()
  const { totals } = seasonSummary({ record, year })
  if (totals.events === 0) return null
  return (
    <Section title={`This season (${year})`}>
      <div className="card">
        <StatGrid>
          <StatTile value={totals.events} label="Events" />
          <StatTile value={winLossLabel(totals.matches)} label="Matches" />
          <StatTile value={totals.formats} label="Formats" />
        </StatGrid>
      </div>
    </Section>
  )
}

const dateOf = (e: Entry) => e.date
const filterOf = (e: Entry): Filter => (e.source === 'league' ? 'league' : e.presetId)

function YourEvents({ events, leagues }: { events: EventEntry[]; leagues: LeagueEntry[] }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [all, setAll] = useState(false)
  const entries = useMemo(
    () => [...events, ...leagues].sort((a, b) => dateOf(b).localeCompare(dateOf(a))),
    [events, leagues],
  )
  const filters = [...new Set(entries.map(filterOf))]
  const shown = entries.filter((e) => filter === 'all' || filterOf(e) === filter)
  const visible = all ? shown : shown.slice(0, LATEST)
  return (
    <Section
      title="Your events"
      action={
        shown.length > LATEST && (
          <TextButton onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `All ${shown.length}`}
          </TextButton>
        )
      }
    >
      {filters.length > 1 && (
        <ChipGroup ariaLabel="Format" layout="scroll">
          {(['all', ...filters] as Filter[]).map((f) => (
            <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'league' ? 'League' : FORMAT_NAMES[f]}
            </Chip>
          ))}
        </ChipGroup>
      )}
      <ListCard label="Your events">
        {visible.map((e) =>
          e.source === 'league' ? (
            <LinkRow
              key={`league:${e.leagueId}`}
              to={`/league/${e.leagueId}`}
              title={e.name}
              subtitle={[eventDay({ date: e.date }), 'League'].filter(Boolean).join(' · ')}
              trailing={<span className="caption">{winLossLabel({ ...e, draws: 0 })}</span>}
            />
          ) : (
            <LinkRow
              key={e.eventId}
              to={resultsPath(e)}
              title={e.name}
              subtitle={[eventDay({ date: e.date }), FORMAT_NAMES[e.presetId]]
                .filter(Boolean)
                .join(' · ')}
              trailing={<span className="caption">{resultLabel({ result: e.result })}</span>}
            />
          ),
        )}
      </ListCard>
    </Section>
  )
}

function LeagueCard({
  leagues,
  playersById,
  ownId,
}: {
  leagues: LeagueEntry[]
  playersById: PlayersById
  ownId: string
}) {
  const season = leagues.find((l) => l.status !== 'completed') ?? leagues[0]
  if (!season) return null
  const found = playersById.get(season.partnerId)
  // A deleted partner stays off the card, as in every list (DESIGN §7).
  const partner = found && isSelectablePlayer(found) ? found : undefined
  const where = [
    DIVISION_LABELS[season.division as keyof typeof DIVISION_LABELS] ?? season.division,
    season.group
      ? `Group ${season.group}${season.groupPlace ? `, ${ordinal({ n: season.groupPlace })}` : ''}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Section
      title="League"
      action={<TextButton to={`/league/${season.leagueId}`}>Open</TextButton>}
    >
      <div className="card space-y-2">
        <p className="text-sm font-semibold text-lob-dark">{season.name}</p>
        {partner && (
          <Link
            to={profilePath({ playerId: partner.id, ownId })}
            className="flex items-center gap-2 text-sm text-lob-slate"
          >
            <Avatar player={partner} size="xs" />
            <span className="truncate">With {partner.name}</span>
          </Link>
        )}
        <p className="caption">
          {[where, winLossLabel({ ...season, draws: 0 }), furthestLabel(season)]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </Section>
  )
}

function People({
  inputs,
  ownId,
  playersById,
}: {
  inputs: ReturnType<typeof useRecordInputs>
  ownId: string
  playersById: PlayersById
}) {
  const { tournaments, matches, registrations, players } = inputs
  const { partners, opponents } = useMemo(() => {
    const stats = buildPlayerStats(
      ownId,
      finishedEventMatches({ tournaments, matches }),
      tournaments,
      registrations,
    )
    return partnerRecords({ stats, players })
  }, [ownId, tournaments, matches, registrations, players])
  return (
    <>
      <PeopleList title="Partners" rows={partners} playersById={playersById} ownId={ownId} />
      <PeopleList title="Opponents" rows={opponents} playersById={playersById} ownId={ownId} />
    </>
  )
}

const GAMES_FORMATS = PRESETS.filter(addsMatchPointsToStats)
  .map((p) => FORMAT_NAMES[p.id])
  .join(', ')

function YourMatches({ record }: { record: PlayerRecord }) {
  const { matches, games } = record.totals
  const total = matchCount(matches)
  if (total === 0) return null
  return (
    <Section title="Your matches">
      <div className="card space-y-2">
        <StatGrid>
          <StatTile value={total} label="Matches" />
          <StatTile value={`${winRate(matches)}%`} label="Win %" />
          {games && <StatTile value={`${games.for}–${games.against}`} label="Games" />}
        </StatGrid>
        {games && <p className="caption">Games count in {GAMES_FORMATS} only.</p>}
      </div>
    </Section>
  )
}
