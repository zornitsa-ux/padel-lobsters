// A draw shown as one Schedule round, so the Schedule tab's preview and swap
// mode work on it, and back again for the save.

import type { SchedulePlayer, ScheduleRound } from '../schedule/types'
import type { MexicanoDraw } from './drawRound'

export function roundFromDraw({ draw }: { draw: MexicanoDraw }): ScheduleRound {
  return {
    round: draw.round,
    label: `Round ${draw.round}`,
    matches: draw.courts.map((c) => ({
      round: draw.round,
      court: c.court,
      team1Ids: [...c.team1],
      team2Ids: [...c.team2],
      completed: false,
    })),
    sitting: [...draw.sitters],
  }
}

// The draw after swaps. The server works out the sitters again (C-13).
export function drawFromRound({
  draw,
  round,
}: {
  draw: MexicanoDraw
  round: ScheduleRound
}): MexicanoDraw {
  const pair = (ids: readonly (string | number)[] | undefined): [string, string] => [
    String(ids?.[0] ?? ''),
    String(ids?.[1] ?? ''),
  ]
  return {
    ...draw,
    sitters: (round.sitting ?? []).map(String),
    courts: round.matches.map((m) => ({
      court: String(m.court ?? ''),
      team1: pair(m.team1Ids),
      team2: pair(m.team2Ids),
    })),
  }
}

// Who a drawn round is checked against after a swap: the draw's in-list, so a
// registered player ticked out isn't "not scheduled" and a sub isn't foreign.
export function drawRoster({
  draw,
  playerById,
}: {
  draw: MexicanoDraw
  playerById: ReadonlyMap<string, SchedulePlayer>
}): SchedulePlayer[] {
  return draw.inPlayerIds.map((id) => playerById.get(id) ?? { id, name: '?' })
}
