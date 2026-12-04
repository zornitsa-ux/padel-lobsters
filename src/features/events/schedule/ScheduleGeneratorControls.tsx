import React from 'react'
import { Download, Shuffle } from 'lucide-react'
import type { SchedulePlayer, ScheduleRound } from './types'
import { roundsForDuration } from './utils'
import { Button } from '../../../components/ui/Button'
import { Tag } from '../../../components/ui/Tag'

export const TEAM_EVENT_NOTE = "The Americano schedule generator doesn't run on team events."

type Props = {
  generated: unknown
  isAdmin: boolean
  genderMode: string
  isLobster: boolean
  registeredPlayers: SchedulePlayer[]
  numCourts: number
  onGenerate: () => void
  generating: boolean
  savedRounds: ScheduleRound[]
  onEditSchedule: () => void
  onDownloadCsv: () => void
  tournamentDuration?: number
  isTeamEvent?: boolean
}

export default function ScheduleGeneratorControls({
  generated,
  isAdmin,
  genderMode,
  isLobster,
  registeredPlayers,
  numCourts,
  onGenerate,
  generating,
  savedRounds,
  onEditSchedule,
  onDownloadCsv,
  tournamentDuration,
  isTeamEvent = false,
}: Props) {
  if (generated || !isAdmin) return null
  if (isTeamEvent) return <p className="card text-sm text-lob-muted">{TEAM_EVENT_NOTE}</p>
  const leftyCount = registeredPlayers.filter((player) => player.isLeftHanded).length

  return (
    <div className="card space-y-3">
      <p className="font-semibold text-lob-slate text-sm">Generate Schedule</p>

      <div className="flex flex-wrap gap-1.5">
        <Tag label={genderMode === 'mixed' ? '🚺🚹 Mixed · gender balanced' : '👥 Same gender'} />
        {leftyCount > 0 && <Tag label={`🤚 ${leftyCount} lefty — kept separate`} />}
        {isLobster && (
          <Tag label={`🦞 ${roundsForDuration(tournamentDuration)} rounds · partners rotate`} />
        )}
      </div>

      <Button
        onClick={onGenerate}
        disabled={generating || registeredPlayers.length < 4}
        fullWidth
        icon={<Shuffle />}
      >
        {generating ? 'Generating...' : 'Generate Pairings'}
      </Button>

      {registeredPlayers.length < 4 && (
        <p className="text-xs text-lob-warning">Register at least 4 players first</p>
      )}

      {savedRounds.length > 0 && (
        <>
          <Button variant="secondary" fullWidth onClick={onEditSchedule}>
            ✏️ Edit existing schedule
          </Button>
          <Button
            variant="neutral"
            fullWidth
            icon={<Download />}
            onClick={onDownloadCsv}
            title="Download the saved schedule as a CSV"
          >
            Download schedule (CSV)
          </Button>
        </>
      )}

      <p className="caption">
        {registeredPlayers.length} players · {numCourts} court{numCourts > 1 ? 's' : ''}
      </p>
    </div>
  )
}
