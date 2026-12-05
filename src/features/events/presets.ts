// An event's preset: the fixed set of parts its format implies (event-system
// DESIGN §4). Lifecycle code asks a part, not which format it is, so a new
// format adds a preset rather than a branch at every caller.

export type EventPreset = {
  id: 'americano' | 'king_of_the_court' | 'signup_only' | 'mexicano'
  format: 'lobster_matching' | 'king_of_court' | 'signup_only' | 'mexicano'
  entry: 'individual' | 'team'
  // `not_recorded`: played to a draw the app shows, scores kept elsewhere.
  // `none`: the app has no part in the play.
  play: 'rounds_drawn_up_front' | 'drawn_each_round' | 'not_recorded' | 'none'
  // `points_to_24`: each match is played to 24 points in total, or to the time cap.
  scoring: 'points_per_match' | 'points_to_24' | 'final_placings' | 'none'
  standingsShown: 'on_reveal' | 'live' | 'on_save' | 'none'
  ratings: 'on' | 'off'
  oscars: boolean
}

export const AMERICANO_PRESET = {
  id: 'americano',
  format: 'lobster_matching',
  entry: 'individual',
  play: 'rounds_drawn_up_front',
  scoring: 'points_per_match',
  standingsShown: 'on_reveal',
  ratings: 'on',
  oscars: true,
} as const satisfies EventPreset

export const KING_OF_THE_COURT_PRESET = {
  id: 'king_of_the_court',
  format: 'king_of_court',
  entry: 'team',
  play: 'not_recorded',
  scoring: 'final_placings',
  standingsShown: 'on_save',
  ratings: 'off',
  oscars: true,
} as const satisfies EventPreset

// An event the app signs people up for but doesn't run (EV-D9): training, an
// outing, a format the app doesn't have yet. The raffle is its only extra.
export const SIGNUP_ONLY_PRESET = {
  id: 'signup_only',
  format: 'signup_only',
  entry: 'individual',
  play: 'none',
  scoring: 'none',
  standingsShown: 'none',
  ratings: 'off',
  oscars: false,
} as const satisfies EventPreset

// Solo, drawn one round at a time from the standings (DESIGN §9).
export const MEXICANO_PRESET = {
  id: 'mexicano',
  format: 'mexicano',
  entry: 'individual',
  play: 'drawn_each_round',
  scoring: 'points_to_24',
  standingsShown: 'live',
  ratings: 'off',
  oscars: true,
} as const satisfies EventPreset

export const PRESETS: readonly EventPreset[] = [
  AMERICANO_PRESET,
  KING_OF_THE_COURT_PRESET,
  SIGNUP_ONLY_PRESET,
  MEXICANO_PRESET,
]

// An unknown or missing format is Americano, the original format.
export function presetFor({ format }: { format?: string | null }): EventPreset {
  return PRESETS.find((p) => p.format === format) ?? AMERICANO_PRESET
}

// Each part reads the preset for a format, so an event row, a form or a preset
// can be passed as it is.
type HasFormat = { format?: string | null }

const RECORDED_PLAY: readonly EventPreset['play'][] = ['rounds_drawn_up_front', 'drawn_each_round']

export const recordsMatches = ({ format }: HasFormat) =>
  RECORDED_PLAY.includes(presetFor({ format }).play)

export const drawsEachRound = ({ format }: HasFormat) =>
  presetFor({ format }).play === 'drawn_each_round'

// Its whole schedule exists up front, so the phase reaches `sealed` once every
// match is scored. A Mexicano draws its next round instead (DESIGN §9).
export const reachesSealed = ({ format }: HasFormat) =>
  presetFor({ format }).play === 'rounds_drawn_up_front'

// The most points a match can hold, both sides together; null for no cap.
export const maxMatchTotal = ({ format }: HasFormat): number | null =>
  presetFor({ format }).scoring === 'points_to_24' ? 24 : null

export const ranksByAverage = ({ format }: HasFormat) =>
  presetFor({ format }).scoring === 'points_to_24'

// Match points that add up across events in player stats. A match to 24 scores
// on another scale, so it counts as a result only (EV-D19).
export const addsMatchPointsToStats = ({ format }: HasFormat) =>
  presetFor({ format }).scoring === 'points_per_match'

// A Schedule tab: Americano's rounds, King of the Court's starting courts.
export const hasSchedule = ({ format }: HasFormat) => presetFor({ format }).play !== 'none'

// A Final Ranking: match points or placings.
export const ranksEntries = ({ format }: HasFormat) => presetFor({ format }).scoring !== 'none'

export const runsOscars = ({ format }: HasFormat) => presetFor({ format }).oscars

export const ratingsOn = ({ format }: HasFormat) => presetFor({ format }).ratings === 'on'

export const savesPlacings = ({ format }: HasFormat) =>
  presetFor({ format }).scoring === 'final_placings'

export const revealsStandings = ({ format }: HasFormat) =>
  presetFor({ format }).standingsShown === 'on_reveal'

export const showsStandingsLive = ({ format }: HasFormat) =>
  presetFor({ format }).standingsShown === 'live'

// Played on court, whether or not the app keeps the scores. A preset the app
// has no part in the play of (an outing, say) is not.
const PLAYED_ON_COURT: readonly EventPreset['play'][] = [
  'rounds_drawn_up_front',
  'drawn_each_round',
  'not_recorded',
]

export const playsOnCourt = ({ format }: HasFormat) =>
  PLAYED_ON_COURT.includes(presetFor({ format }).play)
