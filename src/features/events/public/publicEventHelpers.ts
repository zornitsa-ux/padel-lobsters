import { isEventLocked, type OverTournament } from '../eventPhase.js'
import { teamCount } from '../registration/team/teamHelpers.js'
import type { NormalisedTournament } from '../../../lib/normalise.js'

// Event facts a signed-out visitor may see. Kept explicit (never `*`) so guest
// pages keep working once anon loses the other tournament columns.
export const PUBLIC_EVENT_COLUMNS = [
  'id',
  'name',
  'date',
  'time',
  'duration',
  'location',
  'format',
  'status',
  'notes',
  'max_players',
  'total_price',
  'entry_mode',
].join(',')

export interface PublicEvent extends NormalisedTournament {
  registeredCount: number
}

type CountedEvent = Pick<PublicEvent, 'maxPlayers' | 'registeredCount' | 'entryMode'>

// A team entry holds two registrations; capacity matches the members' roster line.
export const spotsLeft = ({ event }: { event: CountedEvent }): number => {
  const left =
    event.entryMode === 'team'
      ? teamCount({ players: event.maxPlayers }) - teamCount({ players: event.registeredCount })
      : event.maxPlayers - event.registeredCount
  return Math.max(0, left)
}

export const isFull = ({ event }: { event: CountedEvent }): boolean => spotsLeft({ event }) === 0

export const spotsLabel = ({ event }: { event: CountedEvent }): string => {
  const left = spotsLeft({ event })
  if (left === 0) return 'Full'
  const unit = event.entryMode === 'team' ? 'team' : 'spot'
  return `${left} ${unit}${left === 1 ? '' : 's'} left`
}

// Taking sign-ups: status 'upcoming' and before the lock, 12 hours before the
// start (event-system EV-D12, C-9).
export const isOpenToJoin = ({ event, now = new Date() }: { event: OverTournament; now?: Date }) =>
  event.status === 'upcoming' && !isEventLocked({ tournament: event, now })

export const upcomingPublicEvents = ({
  events,
  now = new Date(),
}: {
  events: PublicEvent[]
  now?: Date
}): PublicEvent[] => events.filter((event) => isOpenToJoin({ event, now }))

export const joinPath = ({ event }: { event: Pick<PublicEvent, 'id'> }): string =>
  `/events/${event.id}/join?signup=1`
