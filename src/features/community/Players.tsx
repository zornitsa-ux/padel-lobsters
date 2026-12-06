import { useState, useMemo } from 'react'
import { useApp } from '../../context/useApp'
import { usePlayers } from '../players/usePlayers'
import { AlertBox } from '../../components/ui/AlertBox'
import { Chip, ChipGroup } from '../../components/ui/Chip'
import { Section } from '../../components/ui/Section'
import { Spinner } from '../../components/ui/Spinner'
import { SearchInput } from '../../components/ui/SearchInput'
import { isSelectablePlayer } from '../players/playerSelectors'
import { useRecordInputs, usePlayerRecord } from '../profile/useProfileRecord'
import { eventCounts, sharedWith } from '../profile/playerRecord'
import { eventDay, sideLabel } from '../profile/profileText'
import PlayersList from './PlayersList'
import {
  buildFirstNameCount,
  getDisplayName,
  nearLevel,
  orderPlayersForRender,
  playsSide,
  sortPlayersChronological,
  type SideFilter,
} from './playersSelectors'
import type { CommunityPlayer } from './playersSelectors'
import { loadFailed } from '../../lib/queryState'
import { knownLevel } from '../../lib/level'
import { useFirstEventPlayers } from '../profile/firstEventPlayers'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// Community (profile-revamp DESIGN §4): filters, "In your next event", then everyone.
export default function Players() {
  const { session } = useApp()
  const playersQuery = usePlayers()
  const players: CommunityPlayer[] = playersQuery.data ?? []
  const playersPending = playersQuery.isPending
  const playersFailed = loadFailed(playersQuery)
  // Events count and "played together": from the cached reads the profile uses.
  const inputs = useRecordInputs()
  const claimedId = session?.user?.id ?? null

  const [search, setSearch] = useState('')
  const [side, setSide] = useState<SideFilter | null>(null)
  const [near, setNear] = useState(false)
  const { isFirstTimer } = useFirstEventPlayers()
  const isNew = (p: CommunityPlayer) => isFirstTimer(String(p.id))

  const members = useMemo(
    () => players.filter((p) => (p.status || 'active') === 'active' && isSelectablePlayer(p)),
    [players],
  )
  const firstNameCount = useMemo(() => buildFirstNameCount(members), [members])
  const displayName = (p: CommunityPlayer) => getDisplayName(p.name, firstNameCount)

  const { tournaments, registrations, matches } = inputs
  const counts = useMemo(
    () => eventCounts({ tournaments, registrations, matches, players }),
    [tournaments, registrations, matches, players],
  )
  const { record, upcoming } = usePlayerRecord({ inputs, playerId: claimedId })
  const next = upcoming[0] ?? null

  const ownLevel = knownLevel({
    level: members.find((p) => String(p.id) === claimedId)?.playtomicLevel,
  })
  const matchesFilters = (p: CommunityPlayer) =>
    (!side || playsSide(p, side)) && (!near || nearLevel({ player: p, level: ownLevel }))
  const filtering = Boolean(search.trim() || side || near)

  const filtered = members.filter(
    (p) => p.name?.toLowerCase().includes(search.toLowerCase()) && matchesFilters(p),
  )
  const sorted = useMemo(() => sortPlayersChronological(filtered), [filtered])
  // Self is pinned to the top when no search or filter is active.
  const orderedForRender = useMemo(
    () => orderPlayersForRender(sorted, filtering ? 'filtered' : '', claimedId),
    [sorted, filtering, claimedId],
  )

  const nextPlayers = useMemo(() => {
    if (!next) return []
    const ids = new Set(next.playerIds.filter((id) => id !== claimedId))
    return sortPlayersChronological(members.filter((p) => ids.has(String(p.id)))).map((p, idx) => ({
      p,
      idx,
      isSelf: false,
    }))
  }, [next, members, claimedId])

  const newCount = nextPlayers.filter(({ p }) => isNew(p)).length
  const newCountLine = newCount === 0 ? null : `${newCount} New Lobster${newCount === 1 ? '' : 's'}`

  const togetherLine = (p: CommunityPlayer) => {
    const events = record
      ? (sharedWith({ otherId: String(p.id), record, upcoming, leagues: [] })?.events ?? 0)
      : 0
    return events === 0 ? 'Not played together yet' : `${plural(events, 'event')} together`
  }
  const everyoneLine = (p: CommunityPlayer) =>
    [
      sideLabel({ position: p.preferredPosition ?? '' }),
      plural(counts.get(String(p.id)) ?? 0, 'event'),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <SearchInput
          label="Search players"
          placeholder="Search players…"
          value={search}
          onChange={setSearch}
        />
        <ChipGroup>
          {(['left', 'right'] as const).map((s) => (
            <Chip key={s} selected={side === s} onClick={() => setSide(side === s ? null : s)}>
              {s === 'left' ? 'Left side' : 'Right side'}
            </Chip>
          ))}
          {ownLevel != null && (
            <Chip selected={near} onClick={() => setNear(!near)}>
              Near your level
            </Chip>
          )}
        </ChipGroup>
      </div>

      {next && nextPlayers.length > 0 && (
        <Section title="In your next event">
          <p className="text-sm text-lob-muted">
            {[next.name, eventDay({ date: next.date }), newCountLine].filter(Boolean).join(' · ')}
          </p>
          <PlayersList
            orderedForRender={nextPlayers}
            displayName={displayName}
            ownId={claimedId}
            subtitle={togetherLine}
            isNew={isNew}
          />
        </Section>
      )}

      <Section title={<>Everyone ({members.length})</>}>
        {playersPending ? (
          <Spinner />
        ) : playersFailed ? (
          <AlertBox variant="error">Couldn&apos;t load the players. Reload to try again.</AlertBox>
        ) : (
          <PlayersList
            orderedForRender={orderedForRender}
            displayName={displayName}
            ownId={claimedId}
            subtitle={everyoneLine}
            isNew={isNew}
            emptyTitle={filtering ? 'No players match your search.' : undefined}
          />
        )}
      </Section>
    </div>
  )
}
