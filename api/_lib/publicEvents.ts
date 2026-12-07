import { z } from 'zod'
import {
  PUBLIC_EVENT_COLUMNS,
  type PublicEvent,
} from '../../src/features/events/public/publicEventHelpers.js'
import { tournamentRowSchema } from '../../src/features/events/tournamentSchemas.js'
import { normaliseTournaments } from '../../src/lib/normalise.js'
import { readPublicRows } from './publicRead.js'

// More than the calendar shows: every upcoming event and its 24 past ones.
const MAX_EVENTS = 100

const countRowsSchema = z.array(
  z.object({ tournament_id: z.string().nullable(), registered_count: z.number().nullable() }),
)

/** The newest events with their player counts (CONTRACTS C-2). Null when the read fails. */
export async function readPublicEvents({
  supabaseUrl,
  anonKey,
}: {
  supabaseUrl: string
  anonKey: string
}): Promise<PublicEvent[] | null> {
  const read = (query: string) => readPublicRows({ supabaseUrl, anonKey, query })
  try {
    const [events, counts] = await Promise.all([
      read(`tournaments?select=${PUBLIC_EVENT_COLUMNS}&order=date.desc&limit=${MAX_EVENTS}`),
      read('public_tournament_registration_counts?select=tournament_id,registered_count'),
    ])
    const registered = new Map(
      countRowsSchema.parse(counts).map((row) => [row.tournament_id, row.registered_count ?? 0]),
    )
    return normaliseTournaments(z.array(tournamentRowSchema).parse(events)).map((event) => ({
      ...event,
      registeredCount: registered.get(event.id) ?? 0,
    }))
  } catch {
    return null
  }
}
