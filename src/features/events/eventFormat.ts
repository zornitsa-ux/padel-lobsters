import { PRESET_FORMAT_LABELS } from '../../lib/formatLabels'
import { ratingsApplied } from './eventFinished'
import {
  AMERICANO_PRESET,
  KING_OF_THE_COURT_PRESET,
  MEXICANO_PRESET,
  PRESETS,
  presetFor,
  recordsMatches,
  type EventPreset,
} from './presets'

// What the event form stores for a format: its preset's format and entry mode
// (D-020: King of the Court is played by teams, Americano by individuals).
const formFields = <P extends EventPreset>({ preset }: { preset: P }) => ({
  format: preset.format,
  entryMode: preset.entry,
})

export const AMERICANO = formFields({ preset: AMERICANO_PRESET })
export const KING_OF_THE_COURT = formFields({ preset: KING_OF_THE_COURT_PRESET })

export const isKingOfTheCourt = ({ format }: { format?: string | null }) =>
  format === KING_OF_THE_COURT.format

export const formatOption = ({ format }: { format?: string | null }) =>
  formFields({ preset: presetFor({ format }) })

const PRESET_LABELS: Record<EventPreset['format'], string> = PRESET_FORMAT_LABELS

// Mexicano joins the form with its draw (EV16).
const NOT_OFFERED_YET: readonly EventPreset['format'][] = [MEXICANO_PRESET.format]

export const FORMAT_OPTIONS = PRESETS.filter(({ format }) => !NOT_OFFERED_YET.includes(format)).map(
  ({ format }) => ({ value: format, label: PRESET_LABELS[format] }),
)

export const formatOptionLabel = ({ format }: { format?: string | null }): string =>
  PRESET_LABELS[presetFor({ format }).format]

export type EventKind = { entryMode?: string | null; format?: string | null }

// A saved event's entry_mode decides; the format covers a form not saved yet.
export const isTeamEvent = ({ entryMode, format }: EventKind): boolean =>
  entryMode === 'team' || presetFor({ format }).entry === 'team'

// Scores sync live until ratings are applied, and only for a preset that
// records matches (King of the Court doesn't, D-006).
export const hasLiveScores = ({ status, format }: { status: string; format?: string | null }) =>
  !ratingsApplied({ status }) && recordsMatches({ format })
