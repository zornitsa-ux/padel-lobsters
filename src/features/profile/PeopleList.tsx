import { useState } from 'react'
import Avatar from '../../components/ui/Avatar'
import { ListCard, LinkRow } from '../../components/ui/ListCard'
import { Section } from '../../components/ui/Section'
import { TextButton } from '../../components/ui/TextButton'
import type { PersonRecord } from './playerRecord'
import { profilePath } from './profilePath'
import { winLossLabel } from './profileText'
import type { PlayersById } from './useProfilePeople'

const TOP = 5

/** Partners or opponents (C-4): the top few by matches, then all. Your profile only. */
export function PeopleList({
  title,
  rows,
  playersById,
  ownId,
}: {
  title: string
  rows: PersonRecord[]
  playersById: PlayersById
  ownId: string
}) {
  const [all, setAll] = useState(false)
  if (rows.length === 0) return null
  const shown = all ? rows : rows.slice(0, TOP)
  return (
    <Section
      title={title}
      action={
        rows.length > TOP && (
          <TextButton onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `See all ${rows.length}`}
          </TextButton>
        )
      }
    >
      <ListCard label={title}>
        {shown.map((r) => {
          const player = playersById.get(r.playerId)
          if (!player) return null
          return (
            <LinkRow
              key={r.playerId}
              to={profilePath({ playerId: r.playerId, ownId })}
              leading={<Avatar player={player} size="sm" />}
              title={player.name}
              subtitle={`${r.matches} ${r.matches === 1 ? 'match' : 'matches'} · ${winLossLabel(r)}`}
            />
          )
        })}
      </ListCard>
    </Section>
  )
}
