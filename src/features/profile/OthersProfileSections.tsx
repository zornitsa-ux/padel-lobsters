import { Section } from '../../components/ui/Section'
import { ListCard, LinkRow } from '../../components/ui/ListCard'
import { StatGrid } from '../../components/ui/StatGrid'
import { StatTile } from '../../components/ui/StatTile'
import { PUBLIC_MIN_MATCHES, type PublicRecord, type SharedWith } from './playerRecord'
import { FORMAT_NAMES, eventDay, placeLabel } from './profileText'

const plural = ({ n, one, many }: { n: number; one: string; many: string }) =>
  `${n} ${n === 1 ? one : many}`

const togetherLine = ({ shared }: { shared: SharedWith }) =>
  [
    shared.asPartner > 0
      ? `partners in ${plural({ n: shared.asPartner, one: 'match', many: 'matches' })}`
      : null,
    shared.asOpponent > 0
      ? `opponents in ${plural({ n: shared.asOpponent, one: 'match', many: 'matches' })}`
      : null,
    shared.last ? `last: ${shared.last.name}, ${eventDay({ date: shared.last.date })}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

/** You and them (C-3): what the viewer shares with this member. Only when there's something. */
export function YouAndThem({ shared }: { shared: SharedWith }) {
  return (
    <Section title="You and them">
      <ListCard label="You and them">
        {shared.events > 0 && shared.last && (
          <LinkRow
            to={`/events/${shared.last.eventId}/results`}
            title={`${plural({ n: shared.events, one: 'event', many: 'events' })} together`}
            subtitle={togetherLine({ shared })}
          />
        )}
        {shared.nextTogether && (
          <LinkRow
            to={`/events/${shared.nextTogether.eventId}/info`}
            title={`Next together: ${shared.nextTogether.name}`}
            subtitle={eventDay({ date: shared.nextTogether.date })}
          />
        )}
        {shared.leaguePartner && (
          <LinkRow
            to={`/league/${shared.leaguePartner.leagueId}`}
            title={`League partners: ${shared.leaguePartner.name}`}
          />
        )}
      </ListCard>
    </Section>
  )
}

/** Last 3 months (C-2) and recent events: no win %, no W–L under 10 matches. */
export function OthersRecord({ record }: { record: PublicRecord }) {
  return (
    <>
      <Section title="Last 3 months">
        <div className="card space-y-2">
          <StatGrid>
            <StatTile value={record.events} label="Events" />
            {record.matches && (
              <StatTile
                value={`${record.matches.won}W ${record.matches.lost}L`}
                label={`of ${plural({ n: record.matches.total, one: 'match', many: 'matches' })}`}
              />
            )}
            {record.bestFinish && (
              <StatTile value={placeLabel(record.bestFinish)} label="Best finish" />
            )}
          </StatGrid>
          {!record.matches && record.events > 0 && (
            <p className="caption">Wins and losses show from {PUBLIC_MIN_MATCHES} matches.</p>
          )}
        </div>
      </Section>
      {record.recent.length > 0 && (
        <Section title="Recent events">
          <ListCard label="Recent events">
            {record.recent.map((e) => (
              <LinkRow
                key={e.eventId}
                to={`/events/${e.eventId}/results`}
                title={e.name}
                subtitle={[eventDay({ date: e.date }), FORMAT_NAMES[e.presetId]]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  <span className="caption">{e.place ? placeLabel(e.place) : 'Played'}</span>
                }
              />
            ))}
          </ListCard>
        </Section>
      )}
    </>
  )
}
