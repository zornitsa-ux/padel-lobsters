import type { ReactNode } from 'react'
import Avatar from '../../components/ui/Avatar'
import { FlagImg } from '../../components/ui/CountryPicker'
import { LevelBadge } from '../../components/ui/LevelBadge'
import { Tag } from '../../components/ui/Tag'
import { hasLevel } from '../../lib/level'
import { memberSince, sideLabel } from './profileText'
import { NEW_LOBSTER_LINE, NewLobsterBadge } from './NewLobsterBadge'

export type HeaderPlayer = {
  id: string
  name: string
  avatarUrl?: string | null
  country?: string | null
  playtomicLevel: number | null
  preferredPosition?: string | null
  isLeftHanded?: boolean | null
  created_at?: string | null
}

/**
 * Photo, name, Playtomic level, side, lefty, member since; `extra` adds a tag
 * (events count); `isNew` the New Lobster marker.
 */
export function ProfileHeader({
  player,
  extra,
  action,
  isNew = false,
}: {
  player: HeaderPlayer
  extra?: string | null
  action?: ReactNode
  isNew?: boolean
}) {
  const tags = [
    sideLabel({ position: player.preferredPosition ?? '' }),
    player.isLeftHanded ? 'Lefty' : null,
    extra ?? null,
  ].filter((t): t is string => Boolean(t))
  const since = memberSince({ createdAt: player.created_at })
  return (
    <section aria-label="Profile" className="card space-y-3">
      <div className="flex items-center gap-3">
        <Avatar player={player} size="xl" />
        <div className="flex-1 min-w-0 space-y-1">
          <p className="font-semibold text-lob-dark flex items-center gap-1.5">
            {player.country && <FlagImg code={player.country} />}
            <span className="truncate">{player.name}</span>
            {isNew && <NewLobsterBadge />}
          </p>
          {hasLevel({ level: player.playtomicLevel }) && (
            <LevelBadge level={player.playtomicLevel} size="sm" />
          )}
          {isNew && <p className="text-sm text-lob-slate">{NEW_LOBSTER_LINE}</p>}
          {since && <p className="caption">{since}</p>}
        </div>
        {action}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <Tag key={t} label={t} />
          ))}
        </div>
      )}
    </section>
  )
}
