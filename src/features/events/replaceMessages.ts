import type { ReplaceStatus } from './replaceQueries'

// Each refusal from admin_replace_player (C-8), in words. Wording to Jon in review.
export const REPLACE_MESSAGES: Record<Exclude<ReplaceStatus, 'replaced'>, string> = {
  invalid_input: "Pick a member or type a guest's first name.",
  not_found: 'This event no longer exists. Refresh and try again.',
  no_matches: 'This event has no matches to replace a player in.',
  ratings_applied: "Ratings are already applied, so the matches can't change.",
  not_locked: 'Replace opens 12 hours before the start. Until then, transfer or cancel the spot.',
  not_registered: "That player isn't registered for this event.",
  not_in_unscored_match: 'That player has no match left to play.',
  invalid_member: "That member's account isn't active.",
  member_needs_level: 'That member has no level yet. Enter their level, then try again.',
  already_in_round: 'That member already plays in one of those rounds.',
  invalid_name: "Enter the guest's first name (up to 100 characters).",
  schedule_changed: 'The schedule changed meanwhile. Check it and try again.',
  player_twice_in_round: 'That would put someone in two matches of one round.',
  error: 'Could not replace the player. Please try again.',
}

/** The toast once a replace went through. */
export function replacedMessage({
  outName,
  inName,
  matches,
  noShow,
}: {
  outName: string
  inName: string
  matches: number
  noShow: boolean
}): string {
  const where = `${matches} match${matches === 1 ? '' : 'es'}`
  return `${inName} takes ${outName}'s place in ${where}.${noShow ? ` ${outName} is marked as a no-show.` : ''}`
}
