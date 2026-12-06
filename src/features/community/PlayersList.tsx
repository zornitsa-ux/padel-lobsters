import type { ReactNode } from 'react'
import { User } from 'lucide-react'
import Avatar from '../../components/ui/Avatar'
import { FlagImg } from '../../components/ui/CountryPicker'
import { EmptyState } from '../../components/ui/EmptyState'
import { LinkRow, ListCard } from '../../components/ui/ListCard'
import { Badge } from '../../components/ui/Badge'
import { LevelBadge } from '../../components/ui/LevelBadge'
import type { CommunityPlayer, OrderedPlayer } from './playersSelectors'
import { profilePath } from '../profile/profilePath'
import { NewLobsterBadge } from '../profile/NewLobsterBadge'

interface PlayersListProps {
  orderedForRender: OrderedPlayer<CommunityPlayer>[]
  displayName: (player: CommunityPlayer) => string
  /** The viewer's id: their own row links to their profile. */
  ownId: string | null
  emptyTitle?: string
  /** A line under the name, e.g. side and events count. */
  subtitle?: (player: CommunityPlayer) => ReactNode
  /** At their first event: the New Lobster marker. */
  isNew?: (player: CommunityPlayer) => boolean
}

function PlayerName({
  player,
  name,
  isSelf,
  isNew,
}: {
  player: CommunityPlayer
  name: string
  isSelf: boolean
  isNew: boolean
}) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      {player.country && <FlagImg code={player.country} />}
      <span className="truncate">{name}</span>
      {player.isLeftHanded && <Badge tone="warning" label="L" title="Left-handed" />}
      {isNew && <NewLobsterBadge />}
      {isSelf && <Badge tone="outline" label="You" />}
    </span>
  )
}

export default function PlayersList({
  orderedForRender,
  displayName,
  ownId,
  emptyTitle = 'No players yet. Be the first to join!',
  subtitle,
  isNew,
}: PlayersListProps) {
  if (orderedForRender.length === 0) {
    return <EmptyState icon={<User />} title={emptyTitle} />
  }
  return (
    <ListCard>
      {orderedForRender.map(({ p, isSelf }) => (
        <LinkRow
          key={p.id}
          to={profilePath({ playerId: p.id, ownId })}
          highlighted={isSelf}
          leading={<Avatar player={p} size="md" />}
          title={
            <PlayerName
              player={p}
              name={displayName(p)}
              isSelf={isSelf}
              isNew={isNew?.(p) ?? false}
            />
          }
          subtitle={subtitle?.(p)}
          trailing={<LevelBadge level={p.playtomicLevel} />}
        />
      ))}
    </ListCard>
  )
}
