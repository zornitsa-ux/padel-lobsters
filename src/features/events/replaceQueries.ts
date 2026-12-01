import { supabase } from '../../supabase'

export type ReplaceStatus =
  | 'replaced'
  | 'invalid_input'
  | 'not_found'
  | 'no_matches'
  | 'ratings_applied'
  | 'not_locked'
  | 'not_registered'
  | 'not_in_unscored_match'
  | 'invalid_member'
  | 'member_needs_level'
  | 'already_in_round'
  | 'invalid_name'
  | 'schedule_changed'
  | 'player_twice_in_round'
  | 'error'

export type ReplaceResult = {
  status: ReplaceStatus
  inPlayerId: string | null
  replacedMatches: number
  noShow: boolean
}

// Raised rather than returned (C-8): the swap found the schedule redrawn, or
// the commit-time round check refused it.
const RAISED: readonly ReplaceStatus[] = ['schedule_changed', 'player_twice_in_round']

/** An admin puts a member, or a guest by first name, in a no-show's place (C-8). */
export async function replacePlayer({
  tournamentId,
  outPlayerId,
  inPlayerId,
  guestName,
}: {
  tournamentId: string
  outPlayerId: string
  inPlayerId?: string
  guestName?: string
}): Promise<ReplaceResult> {
  const { data, error } = await supabase.rpc('admin_replace_player', {
    input_tournament_id: tournamentId,
    input_out_player_id: outPlayerId,
    ...(inPlayerId ? { input_in_player_id: inPlayerId } : {}),
    ...(guestName ? { input_guest_name: guestName } : {}),
  })
  if (error) {
    const raised = RAISED.find((code) => error.message?.includes(code))
    if (!raised) console.error('admin_replace_player error:', error)
    return { status: raised ?? 'error', inPlayerId: null, replacedMatches: 0, noShow: false }
  }
  const row = Array.isArray(data) ? data[0] : data
  return {
    status: (row?.status as ReplaceStatus | undefined) ?? 'error',
    inPlayerId: row?.in_player_id ?? null,
    replacedMatches: row?.replaced_matches ?? 0,
    noShow: row?.no_show ?? false,
  }
}
