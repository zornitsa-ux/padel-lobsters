// What players and admins call each stored format. No imports: the api
// functions load this file as native ESM, where an import needs its extension.

export const PRESET_FORMAT_LABELS = {
  lobster_matching: 'Americano - Lobster Matching',
  king_of_court: 'King of the Court',
}

// Formats from before presets (init.sql's old default and its siblings).
const LEGACY_FORMAT_LABELS = {
  americano: 'Americano',
  mexicano: 'Mexicano',
  roundrobin: 'Round Robin',
  knockout: 'Knockout',
}

const FORMAT_LABELS: Record<string, string> = { ...LEGACY_FORMAT_LABELS, ...PRESET_FORMAT_LABELS }

export const formatLabel = (f: string): string =>
  Object.hasOwn(FORMAT_LABELS, f) ? FORMAT_LABELS[f] : f
