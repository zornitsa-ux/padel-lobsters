import { knownLevel } from '../../lib/level'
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

const joinedAt = ({ created_at }: PlayerLike) => {
  const t = created_at ? new Date(created_at).getTime() : 0
  return Number.isNaN(t) ? 0 : t
}

/** A missing or unreadable join date sorts last. */
export function sortPlayersNewestFirst<T extends PlayerLike>(players: T[]): T[] {
  return [...players].sort((a, b) => {
    const ta = joinedAt(a)
    const tb = joinedAt(b)
    if (ta !== tb) return tb - ta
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

// Playtomic levels are rough, so no fixed bands: "near" is within half a level
// of yours, either way (PF-D13). Compared in hundredths, as levels are written.
const NEAR_LEVEL_HUNDREDTHS = 50

/** False when either of you has no level. */
export function nearLevel({
  player,
  level,
}: {
  player: Pick<CommunityPlayer, 'playtomicLevel'>
  level: number | null
}): boolean {
  const theirs = knownLevel({ level: player.playtomicLevel })
  if (theirs == null || level == null) return false
  return Math.abs(Math.round(theirs * 100) - Math.round(level * 100)) <= NEAR_LEVEL_HUNDREDTHS
}
