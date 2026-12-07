import { z } from 'zod'
import {
  PUBLIC_EVENT_COLUMNS,
  type PublicEvent,
} from '../../src/features/events/public/publicEventHelpers.js'
import { tournamentRowSchema } from '../../src/features/events/tournamentSchemas.js'
import { normaliseTournaments } from '../../src/lib/normalise.js'
import { readPublicRows } from './publicRead.js'

// More than the calendar shows (every upcoming event and its 24 past ones)
// and than a year holds for the sitemap: about ten events were played in 2026.
const MAX_EVENTS = 100

const countRowSchema = z.object({ tournament_id: z.string(), registered_count: z.number() })

// One row we can't read is left out, so it can't empty the whole list.
const readable = <T>({ rows, schema }: { rows: unknown; schema: z.ZodType<T> }): T[] => {
  const parsed = z
    .array(z.unknown())
    .parse(rows)
    .map((row) => schema.safeParse(row))
  const dropped = parsed.filter((result) => !result.success).length
  if (dropped) console.warn(`site: ${dropped} unreadable row(s) left out`)
  return parsed.flatMap((result) => (result.success ? [result.data] : []))
}

/** The newest events with their player counts (CONTRACTS C-2). Null when the read fails. */
export async function readPublicEvents({
  supabaseUrl,
  anonKey,
}: {
  supabaseUrl: string
  anonKey: string
}): Promise<PublicEvent[] | null> {
  const read = ({ query }: { query: string }) => readPublicRows({ supabaseUrl, anonKey, query })
  try {
    const [events, counts] = await Promise.all([
      read({
        query: `tournaments?select=${PUBLIC_EVENT_COLUMNS}&order=date.desc&limit=${MAX_EVENTS}`,
      }),
      read({
        query: 'public_tournament_registration_counts?select=tournament_id,registered_count',
      }),
    ])
    const registered = new Map(
      readable({ rows: counts, schema: countRowSchema }).map((row) => [
        row.tournament_id,
        row.registered_count,
      ]),
    )
    return normaliseTournaments(readable({ rows: events, schema: tournamentRowSchema })).map(
      (event) => ({ ...event, registeredCount: registered.get(event.id) ?? 0 }),
    )
  } catch {
    return null
  }
}
