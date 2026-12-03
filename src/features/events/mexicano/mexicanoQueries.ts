import { z } from 'zod'
import { supabase } from '../../../supabase'
import type { MexicanoDraw } from './drawRound'

export type SaveRoundStatus =
  | 'saved'
  | 'not_found'
  | 'not_mexicano'
  | 'not_locked'
  | 'wrong_round'
  | 'round_unscored'
  | 'invalid_draw'
  | 'player_twice_in_round'
  | 'error'

// Each refusal from admin_save_mexicano_round (C-13), in words.
export const SAVE_ROUND_MESSAGES: Record<Exclude<SaveRoundStatus, 'saved'>, string> = {
  not_found: 'This event no longer exists. Refresh and try again.',
  not_mexicano: 'This event is not a Mexicano.',
  not_locked: 'The draw opens when registration closes.',
  wrong_round: 'Someone else saved this round meanwhile. Check the schedule and draw again.',
  round_unscored: 'Score every match of the last round, then draw the next.',
  invalid_draw: 'Every court needs four different players who are in. Draw again.',
  player_twice_in_round: 'That would put someone in two matches of one round.',
  error: 'Could not save the round. Please try again.',
}

export class SaveRoundError extends Error {
  constructor(readonly status: Exclude<SaveRoundStatus, 'saved'>) {
    super(SAVE_ROUND_MESSAGES[status])
    this.name = 'SaveRoundError'
  }
}

const isRefusal = (status: unknown): status is keyof typeof SAVE_ROUND_MESSAGES =>
  typeof status === 'string' && Object.hasOwn(SAVE_ROUND_MESSAGES, status)

const ids = z.array(z.string())
const drawSchema = z.object({
  round: z.number(),
  seed: z.number(),
  inPlayerIds: ids,
  sitters: ids,
  courts: z.array(
    z.object({
      court: z.string(),
      team1: z.tuple([z.string(), z.string()]),
      team2: z.tuple([z.string(), z.string()]),
    }),
  ),
})

/** The event's saved rounds, from their runs (C-12), round 1 first. Admin only. */
export async function fetchMexicanoRuns(tournamentId: string): Promise<MexicanoDraw[]> {
  const { data, error } = await supabase
    .from('schedule_runs')
    .select('report')
    .eq('tournament_id', tournamentId)
    .eq('config->>format', 'mexicano')
  if (error) throw error
  return (data ?? [])
    .map((row) => drawSchema.safeParse(row.report))
    .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
    .sort((a, b) => a.round - b.round)
}

/** Writes round N and its run in one transaction (C-13). Throws SaveRoundError. */
export async function saveMexicanoRound({
  tournamentId,
  draw,
}: {
  tournamentId: string
  draw: MexicanoDraw
}): Promise<void> {
  const { data, error } = await supabase.rpc('admin_save_mexicano_round', {
    input_tournament_id: tournamentId,
    input_draw: draw,
  })
  if (error) {
    const raised = error.message?.includes('player_twice_in_round')
    if (!raised) console.error('admin_save_mexicano_round error:', error)
    throw new SaveRoundError(raised ? 'player_twice_in_round' : 'error')
  }
  const status = (Array.isArray(data) ? data[0] : data)?.status
  if (status === 'saved') return
  throw new SaveRoundError(isRefusal(status) ? status : 'error')
}
