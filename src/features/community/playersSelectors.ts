import { firstName, isAnonymisedName, nameParts } from '../../lib/playerName'

export type PlayerLike = {
  // `players.id` is a uuid — string, never a number.
  id: string
  name?: string | null
  status?: string | null
  created_at?: string | null
}

// Everything the community screens read off a roster row. Deliberately all
// optional: the normalised `Player` from lib/normalise is a superset, and the
// admin PII overlay only fills in some of these.
export interface CommunityPlayer extends PlayerLike {
  avatarUrl?: string | null
  playtomicLevel?: number | null
  country?: string | null
  gender?: string | null
  isLeftHanded?: boolean | null
  preferredPosition?: string | null
  // PII — only ever populated by a scoped admin_get_player_pii read (see
  // useRevealPii); never present just from the public roster.
  email?: string | null
  phone?: string | null
  birthday?: string | null
}

export type OrderedPlayer<T extends PlayerLike> = {
  p: T
  idx: number
  isSelf: boolean
}

export function sortPlayersChronological<T extends PlayerLike>(players: T[]): T[] {
  return [...players].sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0
    if (ta !== tb) return ta - tb
    return String(a.id).localeCompare(String(b.id))
  })
}

export function orderPlayersForRender<T extends PlayerLike>(
  sorted: T[],
  search: string,
  claimedId: string | null | undefined,
): OrderedPlayer<T>[] {
  const withIdx = sorted.map((p, idx) => ({ p, idx, isSelf: false }))
  if (search.trim()) return withIdx

  const cid = claimedId ? String(claimedId) : null
  if (!cid) return withIdx

  const selfPos = withIdx.findIndex((x) => String(x.p.id) === cid)
  if (selfPos === -1) return withIdx

  const selfPair = { ...withIdx[selfPos], isSelf: true }
  const rest = withIdx.filter((_, i) => i !== selfPos)
  return [selfPair, ...rest]
}

export function buildFirstNameCount<T extends PlayerLike>(players: T[]): Record<string, number> {
  const out: Record<string, number> = {}
  players.forEach((p) => {
    const fn = firstName({ name: p.name })
    out[fn] = (out[fn] || 0) + 1
  })
  return out
}

export function getDisplayName(
  name: string | null | undefined,
  firstNameCount: Record<string, number>,
): string {
  const fn = firstName({ name, fallback: '?' })
  if (isAnonymisedName(name)) return fn
  const parts = nameParts(name)
  if (firstNameCount[fn] > 1 && parts.length > 1) {
    return `${fn} ${parts[1][0].toUpperCase()}`
  }
  return fn
}

// ── Filters (profile-revamp DESIGN §4) ───────────────────────────────────────

export type SideFilter = 'left' | 'right'

/** A "both sides" player shows under either side. No side set: under neither. */
export function playsSide(
  player: Pick<CommunityPlayer, 'preferredPosition'>,
  side: SideFilter,
): boolean {
  const position = player.preferredPosition ?? ''
  if (!position) return false
  const left = position === 'left' || position === 'drive'
  const right = position === 'right' || position === 'reves'
  if (!left && !right) return true
  return side === 'left' ? left : right
}

export type LevelBand = { id: string; label: string; min: number; max: number }

// Playtomic levels, lower bound included.
export const LEVEL_BANDS: readonly LevelBand[] = [
  { id: 'under-2', label: 'Under 2', min: -Infinity, max: 2 },
  { id: '2-3', label: '2–3', min: 2, max: 3 },
  { id: '3-4', label: '3–4', min: 3, max: 4 },
  { id: '4-plus', label: '4+', min: 4, max: Infinity },
]

export function inLevelBand(
  player: Pick<CommunityPlayer, 'playtomicLevel'>,
  bandId: string,
): boolean {
  const band = LEVEL_BANDS.find((b) => b.id === bandId)
  const level = player.playtomicLevel
  return band != null && level != null && level >= band.min && level < band.max
}
