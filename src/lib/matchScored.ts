/** The match fields the scored rules read. Scores may arrive as text. */
type ScoreFields = {
  completed?: boolean | null
  score1?: string | number | null
  score2?: string | number | null
}

/**
 * A match counts as scored only with `completed` AND both scores present.
 * The weaker `completed`-only predicate that used to live on the Info tab let a
 * half-saved row read as final.
 */
export function isMatchScored<M extends ScoreFields>(
  match: M,
): match is M & { score1: NonNullable<M['score1']>; score2: NonNullable<M['score2']> } {
  return Boolean(match.completed) && match.score1 != null && match.score2 != null
}

/**
 * The database's rule for a match that keeps its players (`private.match_scored`,
 * C-8): marked completed, or either score set. Looser than `isMatchScored`, so
 * Replace is offered only where the server will move the player.
 */
export function holdsResult(match: ScoreFields): boolean {
  return Boolean(match.completed) || match.score1 != null || match.score2 != null
}
