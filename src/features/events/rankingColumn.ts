import type { PodiumPlace } from '../../components/ui/Podium'
import type { EventStanding } from './eventStandings'

const oneDecimal = (n: number | null | undefined): string => (n == null ? '—' : n.toFixed(1))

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
    value: (s: EventStanding): string | number => (byAverage ? oneDecimal(s.average) : s.points),
    podiumPoints: (s: EventStanding): number =>
      byAverage ? Math.round((s.average ?? 0) * 10) / 10 : s.points,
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
  nameOf: (row: R) => string
}): PodiumPlace[] {
  const { podiumPoints } = rankingColumn({ byAverage })
  return standings
    .filter((s) => s.place != null)
    .slice(0, 3)
    .map((s) => ({ name: nameOf(s), points: podiumPoints(s), place: s.place ?? undefined }))
}
