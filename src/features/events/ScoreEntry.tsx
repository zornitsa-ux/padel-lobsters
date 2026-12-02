import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import type { MatchScoreUpdate } from './matchQueries'
import { TextButton } from '../../components/ui/TextButton'
import { cappedScore, isUnambiguousEntry, scoreLimits } from './scoreLimits'

/* ════════════════════════════════════════════════════════════════════════════
   ScoreEntry — batched score input for a single match.

   Holds both scores in local state and writes ONE `updateMatch` only when both
   are present and something actually changed. Previously each field had its own
   onBlur/onChange that fired `updateMatch(..., completed: true)` independently,
   so a complete score was two RPCs (each followed by a full-table refetch) and
   the match was flagged `completed` after just the first number. Batching here
   halves the writes and never persists a half-entered score.

   Several admins enter scores at once during an event, so an incoming peer
   update must never overwrite a half-typed draft: while the draft is dirty the
   peer's value is parked as `conflict` and offered for the admin to accept,
   rather than silently replacing what they typed.

   variant:
     'input'  — two number boxes, commit on blur (Schedule grid, admin always
                sees the editable boxes)
     'select' — two dropdowns, commit on change (Scores & Ranking cards)
   ════════════════════════════════════════════════════════════════════════════ */

// Only the fields ScoreEntry reads off a (normalised) match row.
interface ScoreEntryMatch {
  id: string
  score1?: number | null
  score2?: number | null
  // Nullable in the `matches` table (column default false, no NOT NULL).
  completed?: boolean | null
}

interface ScoreEntryProps {
  match: ScoreEntryMatch
  onUpdate: (id: string, data: MatchScoreUpdate) => void | Promise<unknown>
  variant?: 'input' | 'select'
  /** Both sides together at most this (the preset's `maxMatchTotal`). */
  maxTotal?: number | null
}

const toStr = (v: number | null | undefined): string => (v == null ? '' : String(v))

export default function ScoreEntry({
  match,
  onUpdate,
  variant = 'input',
  maxTotal = null,
}: ScoreEntryProps) {
  const limits = useMemo(() => scoreLimits({ maxTotal }), [maxTotal])
  const [s1, setS1] = useState<string>(toStr(match.score1))
  const [s2, setS2] = useState<string>(toStr(match.score2))
  // A peer's score that arrived mid-edit, parked instead of applied.
  const [conflict, setConflict] = useState<{ s1: string; s2: string } | null>(null)

  // Latest drafts, readable from the resync effect without widening its deps
  // (which would re-run it on every keystroke and defeat the dirty check).
  const draftRef = useRef({ s1, s2 })
  draftRef.current = { s1, s2 }
  // True once the admin has typed something that hasn't been persisted yet.
  const dirtyRef = useRef(false)
  // input variant only: focus target + flag for the auto-advance effect below.
  const team2InputRef = useRef<HTMLInputElement>(null)
  const autoAdvanceRef = useRef(false)

  const applyExternal = useCallback((next1: string, next2: string) => {
    dirtyRef.current = false
    setConflict(null)
    setS1(next1)
    setS2(next2)
  }, [])

  // Resync when the persisted score changes from elsewhere: a peer's broadcast,
  // a focus refetch, or our own write echoing back. Never clobbers a dirty
  // draft — that's what parks the value as a conflict for the admin to accept.
  useEffect(() => {
    const next1 = toStr(match.score1)
    const next2 = toStr(match.score2)
    const { s1: draft1, s2: draft2 } = draftRef.current
    // Already what we're showing (typically our own write echoing back).
    if (next1 === draft1 && next2 === draft2) {
      dirtyRef.current = false
      setConflict(null)
      return
    }
    if (dirtyRef.current) {
      setConflict({ s1: next1, s2: next2 })
      return
    }
    applyExternal(next1, next2)
  }, [match.score1, match.score2, applyExternal])

  // Commit takes explicit values so a <select> can pass the just-picked value
  // without waiting for the async state update.
  const commit = useCallback(
    (a: string, b: string) => {
      const typed1 = parseInt(a, 10)
      const typed2 = parseInt(b, 10)
      // Only persist a complete score…
      if (Number.isNaN(typed1) || Number.isNaN(typed2)) return
      const capped = cappedScore({ score1: typed1, score2: typed2, limits })
      // …within the match total: past it, the draft stays, marked, unsaved.
      if (capped == null) return
      const { score1: n1, score2: n2 } = capped
      // A complete score settles this admin's intent, so the draft stops being
      // dirty and any parked peer value is resolved — before the changed check,
      // not after. Typing the same score a peer just wrote takes the early
      // return below, and clearing there would leave the cell dirty forever:
      // the resync effect can't re-run (the persisted score never changed), so
      // every later peer update would park as a conflict instead of applying.
      dirtyRef.current = false
      setConflict(null)
      // …and only write if it actually changed.
      if (n1 === (match.score1 ?? null) && n2 === (match.score2 ?? null) && match.completed) return
      onUpdate(match.id, { score1: n1, score2: n2, completed: true })
    },
    [match.id, match.score1, match.score2, match.completed, onUpdate, limits],
  )

  // Both sides typed and together past the match total: shown, never saved.
  const overTotal =
    s1 !== '' &&
    s2 !== '' &&
    cappedScore({ score1: parseInt(s1, 10), score2: parseInt(s2, 10), limits }) == null
  const lineClass = overTotal ? 'border-lob-danger' : 'border-lob-line-strong'

  const markDirty = useCallback(() => {
    dirtyRef.current = true
  }, [])

  // input variant only (autoAdvanceRef is only ever set true from
  // handleTeam1Change below), but declared unconditionally — hooks can't
  // follow the variant==='select' early return below.
  useEffect(() => {
    if (!autoAdvanceRef.current) return
    autoAdvanceRef.current = false
    team2InputRef.current?.focus()
  }, [s1])

  // Rendered under both variants when a peer's score landed mid-edit. Capped
  // and wrapping because the Schedule grid's score column is ~90px wide between
  // two team columns — a wider pill would shove them around.
  const conflictNotice = conflict && (
    <p
      aria-live="polite"
      className="mt-1 w-full max-w-[96px] self-center text-2xs leading-tight font-semibold text-lob-warning-strong bg-lob-warning-soft border border-lob-warning-border rounded-lg px-1 py-0.5"
    >
      Another admin: {conflict.s1 || '—'}–{conflict.s2 || '—'} ·{' '}
      <TextButton
        tone="warning"
        size="inherit"
        hitArea
        onClick={() => applyExternal(conflict.s1, conflict.s2)}
        aria-label={`Use the other admin's score, ${conflict.s1 || '—'}–${conflict.s2 || '—'}`}
      >
        use
      </TextButton>
    </p>
  )

  if (variant === 'select') {
    const onPick = (which: 1 | 2, value: string) => {
      // A half-picked pair stays dirty until commit() persists both sides.
      markDirty()
      if (which === 1) {
        setS1(value)
        commit(value, s2)
      } else {
        setS2(value)
        commit(s1, value)
      }
    }
    const selectClass =
      'w-11 h-9 text-center text-base font-bold border rounded-xl focus:outline-none focus:ring-2 focus:ring-lob-teal bg-white'
    const options = [
      <option key="blank" value="">
        —
      </option>,
      ...Array.from({ length: limits.maxSide + 1 }, (_, i) => (
        <option key={i} value={i}>
          {i}
        </option>
      )),
    ]
    return (
      <div className="flex flex-col items-stretch">
        <div className="flex items-center gap-1">
          <select
            aria-label="Team 1 score"
            value={s1}
            onChange={(e) => onPick(1, e.target.value)}
            aria-invalid={overTotal}
            className={`${selectClass} ${lineClass}`}
          >
            {options}
          </select>
          <span className="text-lob-muted-light font-bold text-sm">-</span>
          <select
            aria-label="Team 2 score"
            value={s2}
            onChange={(e) => onPick(2, e.target.value)}
            aria-invalid={overTotal}
            className={`${selectClass} ${lineClass}`}
          >
            {options}
          </select>
        </div>
        {conflictNotice}
      </div>
    )
  }

  const inputClass =
    'w-10 h-9 text-center text-lg font-bold border rounded-xl focus:outline-none focus:ring-2 focus:ring-lob-teal'
  const onType = (setter: (value: string) => void) => (value: string) => {
    markDirty()
    setter(value)
  }
  const handleTeam1Change = (value: string) => {
    onType(setS1)(value)
    // Flag only — the actual focus() call is deferred to the effect above.
    // Calling it synchronously here would blur team 1 before this render's
    // setS1 has committed, so commit(s1, s2) would read the PREVIOUS s1 —
    // the same staleness the resync effect guards against, but self-inflicted.
    if (isUnambiguousEntry({ value, maxSide: limits.maxSide })) autoAdvanceRef.current = true
  }

  return (
    <div className="flex flex-col items-stretch">
      <div className="flex items-center gap-1">
        <input
          type="number"
          inputMode="numeric"
          min="0"
          max={limits.maxSide}
          aria-label="Team 1 score"
          aria-invalid={overTotal}
          className={`${inputClass} ${lineClass}`}
          value={s1}
          onChange={(e) => handleTeam1Change(e.target.value)}
          onBlur={() => commit(s1, s2)}
        />
        <span className="text-lob-muted-light">-</span>
        <input
          ref={team2InputRef}
          type="number"
          inputMode="numeric"
          min="0"
          max={limits.maxSide}
          aria-label="Team 2 score"
          aria-invalid={overTotal}
          className={`${inputClass} ${lineClass}`}
          value={s2}
          onChange={(e) => onType(setS2)(e.target.value)}
          onBlur={() => commit(s1, s2)}
        />
      </div>
      {conflictNotice}
    </div>
  )
}
