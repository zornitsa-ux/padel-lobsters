import type { PodiumPlace } from '../../components/ui/Podium'
import type { EventStanding } from './eventStandings'

const oneDecimal = (n: number): number => Math.round(n * 10) / 10

const RULES = {
  points: { column: 'Pts', caption: 'Total game points · Tiebreak: matches won → head-to-head' },
  average: {
    column: 'Avg',
    caption: 'Average points per match · Tiebreak: win share → head-to-head',
  },
} as const

/**
 * What a ranking's score column shows: total points, or the average where the
 * preset ranks by it (Mexicano, C-14). Scores and Past events both read it.
 */
export function rankingColumn({ byAverage }: { byAverage: boolean }) {
  const rule = RULES[byAverage ? 'average' : 'points']
  return {
    ...rule,
    value: ({ row }: { row: EventStanding }): string | number =>
      byAverage ? (row.average == null ? '—' : oneDecimal(row.average).toFixed(1)) : row.points,
    podiumPoints: ({ row }: { row: EventStanding }): number =>
      byAverage ? oneDecimal(row.average ?? 0) : row.points,
  }
}

/** The top three placed rows as podium steps; a row with no place stays off. */
export function podiumPlaces<R extends EventStanding>({
  standings,
  byAverage,
  nameOf,
}: {
  standings: readonly R[]
  byAverage: boolean
  nameOf: ({ row }: { row: R }) => string
}): PodiumPlace[] {
  const { podiumPoints } = rankingColumn({ byAverage })
  return standings
    .filter((s) => s.place != null)
    .slice(0, 3)
    .map((row) => ({
      name: nameOf({ row }),
      points: podiumPoints({ row }),
      place: row.place ?? undefined,
    }))
}
