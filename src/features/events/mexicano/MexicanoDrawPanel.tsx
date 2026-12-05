import { useMemo, useState } from 'react'
import { Shuffle } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { OptionRow } from '../../../components/ui/OptionRow'
import { Spinner } from '../../../components/ui/Spinner'
import { AlertBox } from '../../../components/ui/AlertBox'
import { computeMexicanoStandings, mexicanoHeadToHead } from '../../../lib/standings'
import { toPlayerInput, type MmRating } from '../../matchmaking/generateSchedule.service'
import type { NormalisedMatch } from '../matchQueries'
import type { NormalisedRegistration } from '../registrationQueries'
import type { Player } from '../../../lib/normalise'
import { courtNames, courtsFor, drawRound, drawSeed, type MexicanoDraw } from './drawRound'
import { nextDraw, type NextDraw } from './nextDraw'
import { useMexicanoRuns } from './useMexicanoRounds'

// Matches and registrations are undefined until loaded: the roster is seeded
// once, so it waits for them (#255). The draw waits for the learned ratings
// too, or round 1 would be ordered by Playtomic level alone (EV-D16).
type Props = {
  tournamentId: string
  numCourts: number
  matches: readonly NormalisedMatch[] | undefined
  registrations: readonly NormalisedRegistration[] | undefined
  loadFailed: boolean
  players: readonly Player[]
  mmRatings: Record<string, MmRating> | undefined
  onDraw: (draw: MexicanoDraw) => void
}

/** Draw round N of a Mexicano (DESIGN §9): who's in, then the draw, shown before it's saved. */
export default function MexicanoDrawPanel(props: Props) {
  const { tournamentId, matches, registrations } = props
  const runs = useMexicanoRuns({ tournamentId, enabled: true })
  const next = useMemo(
    () =>
      runs.data && matches && registrations
        ? nextDraw({ runs: runs.data, matches, registrations })
        : null,
    [runs.data, matches, registrations],
  )
  if (runs.isError || props.loadFailed) {
    return <AlertBox variant="error">Could not load the draw. Refresh and try again.</AlertBox>
  }
  if (!next) return <Spinner size="inline" />
  // Matches and runs refetch apart after a save: the list starts again once
  // the last round's run is in.
  const lastRunIn = runs.data?.some((r) => r.round === next.round - 1) ?? false
  return (
    <DrawRoster key={`${next.round}:${lastRunIn}`} {...props} next={next} matches={matches ?? []} />
  )
}

function DrawRoster({
  next,
  tournamentId,
  numCourts,
  matches,
  players,
  mmRatings,
  onDraw,
}: Omit<Props, 'matches' | 'registrations' | 'loadFailed'> & {
  next: NextDraw
  matches: readonly NormalisedMatch[]
}) {
  const [inIds, setInIds] = useState(() => new Set(next.defaultIn))
  const playerById = useMemo(() => new Map(players.map((p) => [String(p.id), p])), [players])
  const ticked = next.candidates.filter((id) => inIds.has(id))
  const courtsUsed = courtsFor({ courts: numCourts, playersIn: ticked.length })
  const sitting = ticked.length - courtsUsed * 4
  // Round 1's candidates are the registered: whoever is left out is marked a no-show (EV-D24).
  const leftOut = next.round === 1 ? next.candidates.length - ticked.length : 0

  const toggle = (id: string) =>
    setInIds((prev) => {
      const out = new Set(prev)
      if (!out.delete(id)) out.add(id)
      return out
    })

  const handleDraw = () => {
    const eventMatches = matches.filter((m) => String(m.tournamentId) === tournamentId)
    onDraw(
      drawRound({
        round: next.round,
        inPlayerIds: ticked,
        courts: courtNames({ courts: numCourts }),
        levels: levelsFor({ ids: ticked, playerById, mmRatings }),
        standings: computeMexicanoStandings({ tournamentId, matches: eventMatches }),
        headToHead: mexicanoHeadToHead({ matches: eventMatches }),
        sitCounts: next.sitCounts,
        satLastRound: next.satLastRound,
        seed: drawSeed({ tournamentId, round: next.round }),
      }),
    )
  }

  const blocked = !mmRatings
    ? 'Loading levels…'
    : next.lastRoundUnscored
      ? `Score every match of round ${next.round - 1} first.`
      : ticked.length < 4
        ? 'Tick at least four players.'
        : null

  return (
    <div className="card space-y-3">
      <div>
        <p className="font-semibold text-lob-slate text-sm">Who&apos;s in for round {next.round}</p>
        <p className="caption">
          {ticked.length} in · {courtsUsed} court{courtsUsed === 1 ? '' : 's'}
          {sitting > 0 && ` · ${sitting} sit${sitting === 1 ? 's' : ''} out`}
        </p>
        {leftOut > 0 && (
          <p className="caption">
            Saving marks the {leftOut} left out as no-show{leftOut === 1 ? '' : 's'}.
          </p>
        )}
      </div>
      <div className="space-y-1">
        {next.candidates.map((id) => (
          <OptionRow
            key={id}
            title={playerById.get(id)?.name ?? 'Unknown player'}
            selected={inIds.has(id)}
            onClick={() => toggle(id)}
          />
        ))}
      </div>
      <Button onClick={handleDraw} disabled={blocked != null} fullWidth icon={<Shuffle />}>
        Draw round {next.round}
      </Button>
      {blocked && <p className="caption">{blocked}</p>}
    </div>
  )
}

// The matchmaker's level (EV-D16). A guest, with neither a learned rating nor
// a Playtomic level, is left out: drawRound counts them as the median.
function levelsFor({
  ids,
  playerById,
  mmRatings,
}: {
  ids: readonly string[]
  playerById: Map<string, Player>
  mmRatings: Record<string, MmRating> | undefined
}): Record<string, number> {
  const levels: Record<string, number> = {}
  ids.forEach((id) => {
    const player = playerById.get(id)
    const learned = mmRatings?.[id]
    if (!player || (!learned && player.playtomicLevel == null)) return
    levels[id] = toPlayerInput({
      playerId: id,
      name: player.name,
      playtomicLevel: player.playtomicLevel,
      mmRating: learned?.mu ?? null,
      mmSigma: learned?.sigma ?? null,
      isLeftHanded: player.isLeftHanded,
      gender: player.gender,
    }).mu
  })
  return levels
}
