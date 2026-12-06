import { useEffect, useMemo, useRef, useState } from 'react'
import ConfigPanel from './ui/ConfigPanel'
import SchedulePreview from './ui/SchedulePreview'
import CompareView from './ui/CompareView'
import SwapPanel from './ui/SwapPanel'
import { previewSchedule, toPlayerInput } from './generateSchedule.service'
import type { EventKind } from '../events/eventFormat'
import { useCommitSchedule } from './useMatchmaking'
import { RefusalError } from '../../lib/rpcRefusal'
import { useConfigDerivations } from './useConfigDerivations'
import { suggestSwaps } from './domain/swaps'
import type { SwapSuggestion, SwapTarget } from './domain/swaps'
import type { GenderMode, MatchConfig, ScheduleRun } from './domain/types'
import { ActionRow } from '../../components/ui/ActionRow'
import { Button } from '../../components/ui/Button'
import { AlertBox } from '../../components/ui/AlertBox'
import { useFirstEventPlayers } from '../profile/firstEventPlayers'

type RosterRow = Parameters<typeof toPlayerInput>[0]

export type MatchmakingContainerProps = {
  tournamentId: string
  roster: RosterRow[]
  courts: number
  rounds: number
  genderMode: GenderMode
  // True when the saved schedule already has entered scores. Committing a new
  // schedule wipes them (saveMatches delete+insert), so it is gated behind a
  // typed confirmation.
  scoresEntered: boolean
  tournament?: EventKind
}

const DEFAULT_CONFIG: MatchConfig = { preset: 'balanced' }

const CONFIRM_PHRASE = 'REGENERATE'

const FAILURE_MESSAGE = {
  generate: 'Could not generate a schedule. Check the court and player setup, then try again.',
  alt: 'Could not generate the alternative. Try again, or close and keep the original.',
  fix: 'Could not work out swap options. Try again.',
} as const

// The matches write lands before the audit-run write and they are deliberately
// not one transaction (D-016), so a failure after the matches saved may be
// partial — the copy must not promise that nothing changed. A refused matches
// write changes nothing (#242) and says why.
const SAVE_FAILURE_MESSAGE =
  'Could not finish saving the schedule. Reload to check what was saved before trying again.'

// A container-side seed for reshuffle/compare variety. Container is the impure
// boundary, so Math.random here is fine — the domain stays deterministic per
// the seed it receives.
const freshSeed = (): number => Math.floor(Math.random() * 0x7fffffff)

/**
 * Resolve after the browser has painted. previewSchedule is synchronous and
 * CPU-bound (~0.6–1.1s at 32 players), so without this the busy state never
 * reaches the screen: React batches it, the thread blocks, and the click looks
 * dead (M3.6 Finding 4). Two frames because the first rAF fires *before* the
 * paint that shows the spinner.
 */
const afterPaint = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

// Wires the pure matcher domain + M3.2 commit hook into the configure →
// generate → review → save flow (D-019). All domain calls are pure; only
// commit writes.
export default function MatchmakingContainer({
  tournamentId,
  roster,
  courts,
  rounds,
  genderMode,
  scoresEntered,
  tournament,
}: MatchmakingContainerProps) {
  const [config, setConfig] = useState<MatchConfig>(DEFAULT_CONFIG)
  const [preview, setPreview] = useState<ScheduleRun | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState<null | 'generate' | 'alt' | 'fix'>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Bumped whenever a run lands, to drive the scroll/announce effect. A plain
  // `preview` dep would not fire on reshuffle-to-an-identical-object.
  const [arrival, setArrival] = useState(0)
  const previewRef = useRef<HTMLDivElement>(null)

  // Compare → Alternatives overlay session state (D-023 Resolution / M3.7).
  const [comparing, setComparing] = useState(false)
  const [altConfig, setAltConfig] = useState<MatchConfig>(DEFAULT_CONFIG)
  const [altRun, setAltRun] = useState<ScheduleRun | null>(null)

  // Manual opponent-swap ("Fix" repeat) session state (D-026 / M3.8). Cleared
  // whenever the preview changes so a stale target never lingers.
  const [fixing, setFixing] = useState<{
    target: SwapTarget
    suggestions: SwapSuggestion[]
    showAll: boolean
  } | null>(null)
  // The run before the last applied swap; one-step undo (D-036).
  const [undoRun, setUndoRun] = useState<ScheduleRun | null>(null)

  const commit = useCommitSchedule()
  const { isNewAt } = useFirstEventPlayers()
  const newIds = useMemo(
    () =>
      new Set(
        roster.map((p) => p.playerId).filter((playerId) => isNewAt({ playerId, tournamentId })),
      ),
    [roster, isNewAt, tournamentId],
  )

  const players = useMemo(() => roster.map(toPlayerInput), [roster])

  const playerNamesById = useMemo(
    () => Object.fromEntries(players.map((p) => [p.playerId, p.name])),
    [players],
  )

  const { resolved, priorities, feasibility, presetIntent } = useConfigDerivations({
    config,
    players,
    courts,
    rounds,
    genderMode,
    tournamentId,
  })

  const altDerivations = useConfigDerivations({
    config: altConfig,
    players,
    courts,
    rounds,
    genderMode,
    tournamentId,
  })

  const generateWith = (overrides: MatchConfig): ScheduleRun =>
    previewSchedule(
      { tournamentId, players, courts, rounds, genderMode, config: overrides },
      { tournament },
    )

  // Run a synchronous domain call without freezing the click: flip the busy
  // flag, let it paint, then compute. The thread still blocks during the
  // compute itself — a worker is the escalation if the alternatives view
  // multiplies this cost.
  const runDeferred = async ({
    kind,
    work,
    announce,
    scroll = true,
  }: {
    kind: 'generate' | 'alt' | 'fix'
    work: () => void
    announce: string
    // Bump `arrival` to scroll the new run into view. Off for 'fix': its result
    // is a viewport-anchored overlay, and scrolling away from the chip the admin
    // just clicked is disorienting (D-023 Resolution — auto-scroll rejected).
    scroll?: boolean
  }) => {
    if (busy) return
    setBusy(kind)
    setStatus('')
    setError(null)
    try {
      await afterPaint()
      work()
      setStatus(announce)
      if (scroll) setArrival((n) => n + 1)
    } catch (cause) {
      // Without this the throw escapes as an unhandled rejection: busy clears,
      // nothing renders, and the click is indistinguishable from a dead button.
      console.error(`matchmaking ${kind} failed:`, cause)
      setError(FAILURE_MESSAGE[kind])
    } finally {
      setBusy(null)
    }
  }

  const handleGenerate = () =>
    runDeferred({
      kind: 'generate',
      work: () => {
        const next = generateWith(config)
        setUndoRun(null)
        setPreview(next)
      },
      announce: 'Schedule generated. Review it below.',
    })

  // Open the overlay seeded with the current config, but do NOT generate an
  // alternative — the admin chooses the settings and generates it themselves.
  const handleOpenCompare = () => {
    setAltConfig(config)
    setAltRun(null)
    setError(null)
    setComparing(true)
  }

  const handleGenerateAlt = () =>
    runDeferred({
      kind: 'alt',
      work: () => setAltRun(generateWith({ ...altConfig, seed: freshSeed() })),
      announce: 'Alternative ready.',
    })

  const handleUseAlternative = () => {
    if (altRun) {
      setUndoRun(null)
      setPreview(altRun)
    }
    setComparing(false)
    setAltRun(null)
  }

  const handleCloseCompare = () => {
    setComparing(false)
    setAltRun(null)
  }

  // Compute ranked swap suggestions for one target (D-026, D-036). Deferred
  // through runDeferred so the click stays responsive even though suggestSwaps
  // rebuilds a run per candidate.
  const openSwaps = ({ target, showAll = false }: { target: SwapTarget; showAll?: boolean }) =>
    runDeferred({
      kind: 'fix',
      work: () => {
        if (!preview) return
        const suggestions = suggestSwaps({
          run: preview,
          players,
          genderMode,
          feasibility,
          target,
          ...(showAll && { showAll: true, allowRuleBreaks: true }),
        })
        setFixing({ target, suggestions, showAll })
      },
      announce: 'Swap options ready.',
      scroll: false,
    })

  const handleFixRematch = ({ roundIndex, pair }: { roundIndex: number; pair: [string, string] }) =>
    openSwaps({ target: { kind: 'rematch', roundIndex, pair } })

  const handleFixUnevenCourt = ({
    roundIndex,
    courtIndex,
  }: {
    roundIndex: number
    courtIndex: number
  }) => openSwaps({ target: { kind: 'unevenCourt', roundIndex, courtIndex } })

  const handlePickPlayer = ({ roundIndex, playerId }: { roundIndex: number; playerId: string }) =>
    openSwaps({ target: { kind: 'player', roundIndex, playerId } })

  const handleShowAll = () => {
    if (fixing) openSwaps({ target: fixing.target, showAll: true })
  }

  const handleApplyFix = (suggestion: SwapSuggestion) => {
    setUndoRun(preview)
    setPreview(suggestion.run)
    setFixing(null)
  }

  // Undo while a swap query is pending would let its stale suggestions reopen
  // against the restored run, and Apply would silently redo the swap.
  const handleUndoSwap = () => {
    if (!undoRun || busy) return
    setPreview(undoRun)
    setUndoRun(null)
  }

  const handleCancelFix = () => setFixing(null)

  // A stale fix target (from a since-replaced preview) must never linger.
  useEffect(() => {
    setFixing(null)
  }, [preview])

  // Bring the run into view. Without this the preview mounts below the fold and
  // the click reads as a no-op (M3.6 Finding 4).
  useEffect(() => {
    if (arrival === 0) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    previewRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }, [arrival])

  const doCommit = () => {
    if (!preview) return
    setError(null)
    commit.mutate(
      { run: preview, tournament },
      {
        onSuccess: () => {
          setPreview(null)
          setUndoRun(null)
          setConfirming(false)
          setConfirmText('')
        },
      },
    )
  }

  const handleSave = () => {
    if (!preview) return
    if (scoresEntered) {
      setConfirming(true)
      return
    }
    doCommit()
  }

  return (
    <div className="space-y-4">
      <ConfigPanel
        config={config}
        onConfigChange={setConfig}
        resolvedConfig={resolved}
        presetIntent={presetIntent}
        priorities={priorities}
        feasibility={feasibility}
        playerCount={players.length}
        onGenerate={handleGenerate}
        generating={busy === 'generate'}
      />

      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>

      {(error || commit.isError) && (
        <AlertBox variant="error">
          {error ??
            (commit.error instanceof RefusalError ? commit.error.message : SAVE_FAILURE_MESSAGE)}
        </AlertBox>
      )}

      {preview && (
        <div ref={previewRef} className="scroll-mt-4">
          <SchedulePreview
            run={preview}
            onCompare={handleOpenCompare}
            onSave={handleSave}
            saving={commit.isPending}
            onFixRematch={handleFixRematch}
            onFixUnevenCourt={handleFixUnevenCourt}
            onPickPlayer={handlePickPlayer}
            onUndoSwap={undoRun && !busy ? handleUndoSwap : undefined}
            newIds={newIds}
          />
        </div>
      )}

      {fixing && preview && (
        <SwapPanel
          target={fixing.target}
          suggestions={fixing.suggestions}
          currentRun={preview}
          playerNamesById={playerNamesById}
          showingAll={fixing.showAll}
          onShowAll={handleShowAll}
          onApply={handleApplyFix}
          onCancel={handleCancelFix}
          applying={busy === 'fix'}
          error={error}
        />
      )}

      {preview && (
        <CompareView
          open={comparing}
          onClose={handleCloseCompare}
          original={preview}
          altConfig={altConfig}
          onAltConfigChange={setAltConfig}
          altResolvedConfig={altDerivations.resolved}
          altPresetIntent={altDerivations.presetIntent}
          altPriorities={altDerivations.priorities}
          altFeasibility={altDerivations.feasibility}
          playerCount={players.length}
          onGenerateAlt={handleGenerateAlt}
          generatingAlt={busy === 'alt'}
          altRun={altRun}
          onUseAlternative={handleUseAlternative}
          status={status}
          error={error}
        />
      )}

      {confirming && (
        <AlertBox
          variant="error"
          title="Discard entered scores?"
          actions={
            <div className="space-y-3">
              <input
                type="text"
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                placeholder={CONFIRM_PHRASE}
                className="input"
                autoFocus
              />
              <ActionRow>
                <Button
                  variant="neutral"
                  onClick={() => {
                    setConfirming(false)
                    setConfirmText('')
                  }}
                  disabled={commit.isPending}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={doCommit}
                  disabled={confirmText !== CONFIRM_PHRASE || commit.isPending}
                >
                  {commit.isPending ? 'Saving…' : 'Discard scores & save'}
                </Button>
              </ActionRow>
            </div>
          }
        >
          This tournament already has scores entered. Saving a new schedule replaces every match and
          permanently discards those scores. Type{' '}
          <span className="font-mono font-bold">{CONFIRM_PHRASE}</span> to confirm.
        </AlertBox>
      )}
    </div>
  )
}
