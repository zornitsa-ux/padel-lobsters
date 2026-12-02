// How high a match score goes (event-system PLAN EV15). Pure.

/** Each side's cap when the preset sets no match total. */
export const DEFAULT_MAX_SCORE = 15

export type ScoreLimits = { maxSide: number; maxTotal: number | null }

/** A match total (Mexicano's 24) caps each side at that total too. */
export const scoreLimits = ({ maxTotal }: { maxTotal: number | null }): ScoreLimits => ({
  maxSide: maxTotal ?? DEFAULT_MAX_SCORE,
  maxTotal,
})

/**
 * Typed into a score box, `value` can't grow into another valid score, so focus
 * can move on. A single digit can when ten times it is still in range: with 15,
 * "1" may be "15"; with 24, "2" may be "22".
 */
export const isUnambiguousEntry = ({ value, maxSide }: { value: string; maxSide: number }) =>
  value.length >= 2 || (value.length === 1 && Number(value) * 10 > maxSide)

/**
 * The score to save, each side held to `maxSide`; null when the sides together
 * pass `maxTotal`, so the field refuses it.
 */
export function cappedScore({
  score1,
  score2,
  limits,
}: {
  score1: number
  score2: number
  limits: ScoreLimits
}): { score1: number; score2: number } | null {
  const clamp = (n: number) => Math.max(0, Math.min(limits.maxSide, n))
  const capped = { score1: clamp(score1), score2: clamp(score2) }
  if (limits.maxTotal != null && capped.score1 + capped.score2 > limits.maxTotal) return null
  return capped
}
