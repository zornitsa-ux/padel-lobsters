// What players and admins call each stored format. No imports: the api
// functions load this file as native ESM, where an import needs its extension.

// The event form's name for each preset format.
export const PRESET_FORMAT_LABELS = {
  lobster_matching: 'Americano - Lobster Matching',
  king_of_court: 'King of the Court',
  signup_only: 'Signup only',
}

// Formats from before presets (init.sql's old default and its siblings).
const LEGACY_FORMAT_LABELS = {
  americano: 'Americano',
  mexicano: 'Mexicano',
  roundrobin: 'Round Robin',
  knockout: 'Knockout',
}

// Players aren't shown a format line for these (event-system EV-D9).
const UNNAMED_FORMATS = new Set(['signup_only'])

const FORMAT_LABELS: Record<string, string> = { ...LEGACY_FORMAT_LABELS, ...PRESET_FORMAT_LABELS }

/** The format as players see it; '' for a format they aren't shown. */
export const formatLabel = (f: string): string => {
  if (UNNAMED_FORMATS.has(f)) return ''
  return Object.hasOwn(FORMAT_LABELS, f) ? FORMAT_LABELS[f] : f
}
