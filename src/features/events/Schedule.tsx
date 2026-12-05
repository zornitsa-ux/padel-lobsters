import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../../context/useApp'
import { usePlayers } from '../players/usePlayers'
import { useMatches, useMatchActions } from './useMatches'
import { useRegistrations } from './useRegistrations'
import { Shuffle, AlertCircle, Trophy, Users, Download, ArrowRight } from 'lucide-react'
import validateSchedule from './validateSchedule'
import { formatLabel } from '../../lib/formatLabels'
import { shortName } from './scheduleHelpers'
import ScoreEntry from './ScoreEntry'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { useTournamentSync } from './useTournamentSync'
import { hasLiveScores, isKingOfTheCourt, isTeamEvent } from './eventFormat'
import KingOfCourtAdmin from './kingOfCourt/KingOfCourtAdmin'
import KingOfCourtPlayerSchedule from './kingOfCourt/KingOfCourtPlayerSchedule'
import ScheduleGeneratorControls from './schedule/ScheduleGeneratorControls'
import ScheduleValidationSummary from './schedule/ScheduleValidationSummary'
import MatchmakingContainer from '../matchmaking/MatchmakingContainer'
import { useMmRatings } from '../matchmaking/useMatchmaking'
import { eventLockMs, holdsResult, isEventLocked, scoringProgress } from './eventPhase'
import { lockLabel } from './registrationCloses'
import {
  buildPlayerById,
  buildSavedRounds,
  buildScheduleCsv,
  cloneRounds,
  downloadCsvFile,
  shownTeamLevel,
  findNextUnscoredMatch,
  roundsForDuration,
  swapInRounds,
  type SwapSlot,
} from './schedule/utils'
import type { EntityId, ScheduleRound, ScheduleWarning } from './schedule/types'
import type { EventNavigate } from './eventHelpers'
import type { NormalisedTournament, Player } from '../../lib/normalise'
import type { GenderMode } from '../matchmaking/domain/types'
import { savedCourtChip } from '../matchmaking/ui/genderCopy'
import { CourtGenderChip } from '../matchmaking/ui/genderMarks'
import { SwapPlayer } from './SwapPlayer'
import { Button } from '../../components/ui/Button'
import { TextButton } from '../../components/ui/TextButton'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Chip } from '../../components/ui/Chip'
import { AlertBox } from '../../components/ui/AlertBox'
import { Well } from '../../components/ui/Well'
import { Tag } from '../../components/ui/Tag'
import { levelOrNoLevelStart } from '../../lib/level'
import { drawsEachRound, maxMatchTotal } from './presets'
import { SAVE_SCHEDULE_MESSAGES, type NormalisedMatch } from './matchQueries'
import type { NormalisedRegistration } from './registrationQueries'
import { RefusalError } from '../../lib/rpcRefusal'
import MexicanoDrawPanel from './mexicano/MexicanoDrawPanel'
import { useSaveMexicanoRound } from './mexicano/useMexicanoRounds'
import { drawFromRound, drawRoster, roundFromDraw } from './mexicano/drawPreview'
import type { MexicanoDraw } from './mexicano/drawRound'

// A player slot the admin has tapped first in swap mode.
type SwapAnchor = SwapSlot & { playerId: EntityId }

// Stable while loading, so memos keyed on them don't rerun each render.
const NO_MATCHES: NormalisedMatch[] = []
const NO_REGISTRATIONS: NormalisedRegistration[] = []

// ── Component ────────────────────────────────────────────────────────────────

export default function Schedule({
  tournament,
  onNavigate,
}: {
  tournament: NormalisedTournament | null
  onNavigate: EventNavigate
}) {
  const { isAdmin } = useApp()
  const { saveMatches, updateMatch } = useMatchActions()
  const { data: players = [] } = usePlayers()
  const matchesQuery = useMatches(tournament?.id)
  const registrationsQuery = useRegistrations(tournament?.id)
  const matchesData = matchesQuery.data
  const registrationsData = registrationsQuery.data
  const savedMatches = matchesData ?? NO_MATCHES
  const regsData = registrationsData ?? NO_REGISTRATIONS
  const saveRound = useSaveMexicanoRound()

  const [generating, setGenerating] = useState(false)
  const [generated, setGenerated] = useState<ScheduleRound[] | null>(null)
  // The unsaved Mexicano draw that `generated` previews.
  const [drawn, setDrawn] = useState<MexicanoDraw | null>(null)
  // What the last save saved, shown until the next draw or edit.
  const [savedNote, setSavedNote] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [activeRound, setActiveRound] = useState(0)
  const [swapMode, setSwapMode] = useState(false)
  const [swapFirst, setSwapFirst] = useState<SwapAnchor | null>(null)
  const [swapWarnings, setSwapWarnings] = useState<string[]>([]) // warnings after a swap
  const [scheduleWarnings, setScheduleWarnings] = useState<ScheduleWarning[]>([]) // full validation after generate
  // Match to scroll/focus once its round becomes active — set by "Next unscored match".
  const [pendingFocusMatchId, setPendingFocusMatchId] = useState<EntityId | null>(null)
  const matchRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  // Load saved schedule into edit preview
  const handleEditSchedule = () => {
    if (!isAdmin) {
      onNavigate?.('settings')
      return
    }
    setGenerated(cloneRounds(savedRounds))
    setSavedNote(null)
    setSwapMode(true)
  }

  const handlePlayerTap = ({ slot, playerId }: { slot: SwapSlot; playerId: EntityId }) => {
    if (!swapMode || !generated) return
    if (!swapFirst) {
      setSwapFirst({ ...slot, playerId })
      return
    }
    if (swapFirst.playerId === playerId) {
      setSwapFirst(null)
      return
    }
    const swapped = swapInRounds({ rounds: generated, from: swapFirst, to: slot })
    const next = drawn ? swapped : withTeamLevels({ rounds: swapped, slots: [swapFirst, slot] })
    const roster = drawn ? drawRoster({ draw: drawn, playerById }) : registeredPlayers
    const allWarnings = validateSchedule(next, roster, scheduleGenderMode)
    setScheduleWarnings(allWarnings)
    setSwapWarnings(allWarnings.filter((w) => w.severity === 'error').map((w) => w.message))
    setGenerated(next)
    setSwapFirst(null)
  }

  // Re-adds the levels of the matches a swap touched. A drawn Mexicano round
  // has none: its order comes from the standings.
  const withTeamLevels = ({ rounds, slots }: { rounds: ScheduleRound[]; slots: SwapSlot[] }) => {
    const lvl = (ids: EntityId[] = []) =>
      ids.reduce<number>(
        (sum, id) =>
          sum + levelOrNoLevelStart({ level: playerById.get(String(id))?.playtomicLevel }),
        0,
      )
    const touched = (ri: number, mi: number) =>
      slots.some((s) => s.roundIdx === ri && s.matchIdx === mi)
    return rounds.map((r, ri) => ({
      ...r,
      matches: r.matches.map((m, mi) =>
        touched(ri, mi) ? { ...m, team1Level: lvl(m.team1Ids), team2Level: lvl(m.team2Ids) } : m,
      ),
    }))
  }

  // Hooks must run on every render — these were moved above the early
  // `if (!tournament) return …` below. The data-deriving expressions are
  // guarded so they degrade to empty arrays when tournament is null.
  const regs = useMemo(() => regsData.filter((r) => r.status === 'registered'), [regsData])
  const registeredPlayers = useMemo(() => {
    const registeredIds = new Set(regs.map((reg) => String(reg.playerId)))
    return players.filter((player) => registeredIds.has(String(player.id)))
  }, [players, regs])
  const numCourts = tournament ? (tournament.courts || []).length || 1 : 1
  const format = tournament ? tournament.format || 'lobster_matching' : 'lobster_matching'
  const genderMode = tournament ? tournament.genderMode || 'mixed' : 'mixed'
  const isLobster = format === 'lobster_matching'
  const mexicano = tournament ? drawsEachRound(tournament) : false
  // A Mexicano's draw doesn't read gender, so nothing checks or marks it.
  const scheduleGenderMode = mexicano ? undefined : genderMode

  // Matchmaking V2 is the only generator, for every event regardless of
  // `format`. Gating this on `isLobster` was the bug: init.sql defaulted
  // `format` to 'americano', so any event created without an explicit format
  // (seed rows, anything predating D-020) silently fell through to the legacy
  // annealed path — since deleted along with the other V1 generators.
  const teamEvent = tournament ? isTeamEvent(tournament) : false
  const useV2Matcher = isAdmin && !teamEvent
  const v2GenderMode: GenderMode = (['men', 'women', 'mixed'] as const).includes(
    genderMode as GenderMode,
  )
    ? (genderMode as GenderMode)
    : 'mixed'
  const v2Rounds = roundsForDuration(tournament?.duration)
  const scoresEntered = useMemo(() => (savedMatches || []).some(holdsResult), [savedMatches])
  // The learned prior comes from the admin-only RPC, not the roster: mm_* is
  // excluded from players_public (DESIGN §5), so reading it off `players` would
  // always be null and every event would re-seed from playtomic_level.
  const mmRatingsQuery = useMmRatings({ enabled: useV2Matcher })
  const mmRatings = mmRatingsQuery.data
  const v2Roster = useMemo(
    () =>
      registeredPlayers.map((p) => {
        const learned = mmRatings?.[String(p.id)]
        return {
          playerId: String(p.id),
          name: p.name,
          playtomicLevel: p.playtomicLevel ?? null,
          mmRating: learned?.mu ?? null,
          mmSigma: learned?.sigma ?? null,
          isLeftHanded: Boolean(p.isLeftHanded),
          gender: p.gender ?? null,
        }
      }),
    [registeredPlayers, mmRatings],
  )

  // Group saved matches by round, and keep matches within a round sorted
  // by court number ascending (Court 1 first, etc.) so the admin always
  // sees courts in the same natural order.
  const savedRounds = useMemo(() => buildSavedRounds(savedMatches), [savedMatches])

  // Scoring progress is read off the saved schedule, not a live preview —
  // an in-progress reshuffle has no real scores to count.
  const savedFlatMatches = useMemo(() => savedRounds.flatMap((r) => r.matches), [savedRounds])
  const { scored: scoredCount, total: totalMatchCount } = useMemo(
    () => scoringProgress({ matches: savedFlatMatches }),
    [savedFlatMatches],
  )
  const nextUnscored = useMemo(() => findNextUnscoredMatch(savedRounds), [savedRounds])

  const playerById = useMemo(() => buildPlayerById(players), [players])
  const getPlayer = useCallback((id: EntityId) => playerById.get(String(id)), [playerById])
  const sn = (p: Player) => shortName(p, registeredPlayers) // smart short name

  const handleJumpToNextUnscored = useCallback(() => {
    if (!nextUnscored) return
    setActiveRound(nextUnscored.roundIndex)
    setPendingFocusMatchId(nextUnscored.matchId ?? null)
  }, [nextUnscored])

  // Runs after the target round has rendered (activeRound in the deps),
  // once the match's ref is mounted.
  useEffect(() => {
    if (pendingFocusMatchId == null) return
    const el = matchRefs.current.get(String(pendingFocusMatchId))
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.querySelector<HTMLInputElement>('input, select')?.focus()
    setPendingFocusMatchId(null)
  }, [pendingFocusMatchId, activeRound])

  // Sync peer score updates in real-time while the tournament is active.
  useTournamentSync({
    tournamentId: tournament?.id,
    enabled: tournament != null && hasLiveScores(tournament),
  })

  if (!tournament) {
    return (
      <EmptyState
        icon={<AlertCircle />}
        title="No event selected"
        action={<Button onClick={() => onNavigate('tournament')}>Go to Events</Button>}
      />
    )
  }

  // King of the Court has no matches to generate or score (DESIGN §3.4).
  if (isKingOfTheCourt(tournament)) {
    return isAdmin ? (
      <KingOfCourtAdmin tournament={tournament} />
    ) : (
      <KingOfCourtPlayerSchedule tournament={tournament} />
    )
  }

  const display = generated || savedRounds
  const isPlayer = (p: Player | undefined): p is Player => Boolean(p)
  const roundCourts = (display?.[activeRound]?.matches ?? []).map((m) => ({
    team1: m.team1Ids?.map(getPlayer).filter(isPlayer) || [],
    team2: m.team2Ids?.map(getPlayer).filter(isPlayer) || [],
  }))

  // MatchmakingContainer is the only generator (`useV2Matcher = isAdmin`), so
  // this handler is only ever reached by a non-admin, who gets bounced.
  const handleGenerate = () => {
    onNavigate?.('settings')
  }

  const closePreview = () => {
    setSaveError(null)
    setGenerated(null)
    setDrawn(null)
    setSwapMode(false)
    setSwapFirst(null)
    setSwapWarnings([])
    setScheduleWarnings([])
  }

  const handleDrawn = (draw: MexicanoDraw) => {
    saveRound.reset()
    setSavedNote(null)
    setDrawn(draw)
    setGenerated([roundFromDraw({ draw })])
    setActiveRound(0)
  }

  // Only the new round is written (C-13): earlier rounds stay as they are.
  const handleSaveRound = ({ draw, round }: { draw: MexicanoDraw; round: ScheduleRound }) =>
    saveRound.mutate(
      { tournamentId: tournament.id, draw: drawFromRound({ draw, round }) },
      {
        onSuccess: () => {
          closePreview()
          setSavedNote(`Round ${draw.round} saved`)
          setActiveRound(draw.round - 1)
        },
      },
    )

  const handleSave = async () => {
    if (!generated) return
    if (drawn) return handleSaveRound({ draw: drawn, round: generated[0] })
    setGenerating(true)
    setSaveError(null)
    try {
      await saveMatches(
        tournament.id,
        generated.map((r) => r.matches),
      )
      setSavedNote('Schedule saved!')
      setGenerated(null)
    } catch (error) {
      setSaveError(error instanceof RefusalError ? error.message : SAVE_SCHEDULE_MESSAGES.error)
    } finally {
      setGenerating(false)
    }
  }

  /**
   * Export the current preview (or saved) schedule as a CSV the admin can
   * open in Excel / Google Sheets / Numbers to sanity-check pairings
   * before committing. Each row is one court-match, plus a summary of
   * players-sitting-out per round at the top of the file.
   */
  const handleDownloadCsv = () => {
    const rounds = generated || savedRounds
    if (!rounds?.length) return
    const { filename, content } = buildScheduleCsv({
      rounds,
      players,
      tournament,
      numCourts,
      registeredCount: registeredPlayers.length,
      isPreview: Boolean(generated),
    })
    downloadCsvFile(filename, content)
  }

  return (
    <div className="space-y-4">
      {/* Info */}
      <div className="card flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-lob-slate">
          <Users size={15} className="text-lob-teal" />
          {registeredPlayers.length} players · {numCourts} court{numCourts > 1 ? 's' : ''}
        </div>
        <Tag label={formatLabel(format)} />
      </div>

      {/* Scoring progress — saved schedule only; a live preview has nothing
          real to count yet. */}
      {totalMatchCount > 0 && (
        <div className="card space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-lob-slate">
              {scoredCount} of {totalMatchCount} scored
            </span>
            {isAdmin && !generated && nextUnscored && (
              <Button
                variant="neutral"
                size="sm"
                trailingIcon={<ArrowRight />}
                onClick={handleJumpToNextUnscored}
              >
                Next unscored match
              </Button>
            )}
          </div>
          <ProgressBar value={(scoredCount / totalMatchCount) * 100} />
        </div>
      )}

      {/* Generator controls — admin-only. Players never see this box;
          they only see the saved schedule once an admin has generated it.
          Lobster events are served by MatchmakingContainer; the legacy controls
          below only appear for older non-Lobster events. The saved-schedule
          display underneath is shared by both. */}
      {isAdmin && !isEventLocked({ tournament }) ? (
        <DrawOpensNotice lockMs={eventLockMs({ tournament })} />
      ) : mexicano ? (
        isAdmin &&
        !generated && (
          <MexicanoDrawPanel
            tournamentId={String(tournament.id)}
            numCourts={numCourts}
            matches={matchesData}
            registrations={registrationsData}
            loadFailed={
              matchesQuery.isError ||
              registrationsQuery.isError ||
              (mmRatingsQuery.isError && !mmRatings)
            }
            players={players}
            mmRatings={mmRatings}
            onDraw={handleDrawn}
          />
        )
      ) : useV2Matcher ? (
        <MatchmakingContainer
          tournamentId={String(tournament.id)}
          roster={v2Roster}
          courts={numCourts}
          rounds={v2Rounds}
          genderMode={v2GenderMode}
          scoresEntered={scoresEntered}
          tournament={tournament}
        />
      ) : (
        <ScheduleGeneratorControls
          generated={generated}
          isAdmin={isAdmin}
          genderMode={genderMode}
          isLobster={isLobster}
          registeredPlayers={registeredPlayers}
          numCourts={numCourts}
          onGenerate={handleGenerate}
          generating={generating}
          savedRounds={savedRounds}
          onEditSchedule={handleEditSchedule}
          onDownloadCsv={handleDownloadCsv}
          tournamentDuration={tournament.duration}
          isTeamEvent={teamEvent}
        />
      )}

      {/* Preview banner + swap + save */}
      {generated && (
        <div className="space-y-2">
          <AlertBox
            variant="warning"
            icon={<AlertCircle />}
            title="Preview — not saved yet"
            actions={
              <div className="flex items-center gap-1.5 flex-wrap">
                <TextButton tone="neutral" onClick={closePreview}>
                  Cancel
                </TextButton>
                <Button
                  variant="neutral"
                  size="sm"
                  icon={<Download />}
                  onClick={handleDownloadCsv}
                  title="Download the preview as a CSV you can review offline before saving"
                >
                  Download
                </Button>
                {!drawn && (
                  <TextButton tone="warning" onClick={handleGenerate}>
                    Reshuffle
                  </TextButton>
                )}
                <Button size="sm" onClick={handleSave} disabled={generating || saveRound.isPending}>
                  Save
                </Button>
              </div>
            }
          />
          {/* Swap mode toggle */}
          {isAdmin && (
            <Chip
              selected={swapMode}
              onClick={() => {
                setSwapMode((s) => !s)
                setSwapFirst(null)
                setSwapWarnings([])
              }}
            >
              ↔️ Swap players
            </Chip>
          )}
          {isAdmin && swapMode && (
            <p className="text-sm font-semibold text-lob-teal" aria-live="polite">
              {swapFirst
                ? '👆 Tap another player to swap with.'
                : 'Swap mode is on: tap the first player.'}
            </p>
          )}
          {/* Swap conflict warnings */}
          {swapWarnings.length > 0 && (
            <AlertBox variant="error" icon={<AlertCircle />} title="Partnership conflicts detected">
              <ul className="space-y-0.5">
                {swapWarnings.map((w, i) => (
                  <li key={i}>• {w}</li>
                ))}
              </ul>
            </AlertBox>
          )}
          {drawn && saveRound.isError && (
            <AlertBox variant="error">{saveRound.error.message}</AlertBox>
          )}
          {saveError && <AlertBox variant="error">{saveError}</AlertBox>}
          <ScheduleValidationSummary warnings={scheduleWarnings} showSuccess={Boolean(generated)} />
        </div>
      )}

      {savedNote && <AlertBox variant="success" icon={<Trophy />} title={savedNote} />}

      {/* Round tabs */}
      {display.length > 0 && (
        <>
          <SegmentedControl
            ariaLabel="Round"
            layout="scroll"
            options={display.map((r, i) => ({ value: i, label: r.label }))}
            value={activeRound}
            onChange={setActiveRound}
          />

          {/* Active round matches */}
          {display[activeRound] && (
            <div className="space-y-3">
              {display[activeRound].note && (
                <Well>
                  <p className="text-sm text-lob-muted text-center">{display[activeRound].note}</p>
                </Well>
              )}

              {display[activeRound].matches.length === 0 && !display[activeRound].note && (
                <EmptyState variant="inline" title="No matches for this round" />
              )}

              {display[activeRound].matches.map((match, i) => {
                const { team1: t1, team2: t2 } = roundCourts[i]
                const isSwapping = swapMode && generated

                return (
                  <div
                    key={match.id || i}
                    ref={(el) => {
                      const key = match.id != null ? String(match.id) : null
                      if (!key) return
                      if (el) matchRefs.current.set(key, el)
                      else matchRefs.current.delete(key)
                    }}
                    className={`card transition-all ${isSwapping ? 'ring-2 ring-lob-teal/30' : ''}`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-1.5">
                        {match.court && <Tag label={match.court} />}
                        {scheduleGenderMode === 'mixed' && (
                          <CourtGenderChip
                            chip={savedCourtChip({ court: roundCourts[i], round: roundCourts })}
                          />
                        )}
                      </div>
                      {match.completed && (
                        <span className="text-xs text-lob-success font-semibold">✓ Done</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Team 1 */}
                      <div className="flex-1">
                        {t1.map((p, pi) => (
                          <SwapPlayer
                            key={p.id}
                            name={p.name}
                            label={sn(p)}
                            isLeftHanded={p.isLeftHanded}
                            side="left"
                            swapping={Boolean(isSwapping)}
                            selected={swapFirst?.playerId === p.id}
                            onTap={() =>
                              handlePlayerTap({
                                slot: {
                                  roundIdx: activeRound,
                                  matchIdx: i,
                                  team: 1,
                                  playerIdx: pi,
                                },
                                playerId: p.id,
                              })
                            }
                          />
                        ))}

                        {shownTeamLevel(match.team1Level) != null && (
                          <p className="caption mt-1">Avg {(match.team1Level! / 2).toFixed(1)}</p>
                        )}
                      </div>

                      {/* Score */}
                      <div className="flex-shrink-0 flex flex-col items-center gap-1">
                        <span className="text-xs text-lob-muted-light font-medium">vs</span>
                        {match.id && isAdmin ? (
                          <ScoreEntry
                            match={{
                              id: String(match.id),
                              score1: match.score1 ?? null,
                              score2: match.score2 ?? null,
                              completed: Boolean(match.completed),
                            }}
                            onUpdate={updateMatch}
                            variant="input"
                            maxTotal={maxMatchTotal({ format })}
                          />
                        ) : (
                          <div className="flex items-center gap-1 text-lg font-bold text-lob-slate">
                            <span>{match.score1 ?? '—'}</span>
                            <span className="text-lob-muted-light/60">-</span>
                            <span>{match.score2 ?? '—'}</span>
                          </div>
                        )}
                      </div>

                      {/* Team 2 */}
                      <div className="flex-1 text-right">
                        {t2.map((p, pi) => (
                          <SwapPlayer
                            key={p.id}
                            name={p.name}
                            label={sn(p)}
                            isLeftHanded={p.isLeftHanded}
                            side="right"
                            swapping={Boolean(isSwapping)}
                            selected={swapFirst?.playerId === p.id}
                            onTap={() =>
                              handlePlayerTap({
                                slot: {
                                  roundIdx: activeRound,
                                  matchIdx: i,
                                  team: 2,
                                  playerIdx: pi,
                                },
                                playerId: p.id,
                              })
                            }
                          />
                        ))}

                        {shownTeamLevel(match.team2Level) != null && (
                          <p className="caption mt-1">Avg {(match.team2Level! / 2).toFixed(1)}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* Sitting out */}
              {(display[activeRound].sitting || []).length > 0 && (
                <Well>
                  <p className="text-xs font-semibold text-lob-muted">Sitting out this round</p>
                  <div className="flex flex-wrap gap-2">
                    {(display[activeRound].sitting || []).map((id, si) => {
                      const p = getPlayer(id)
                      if (!p) return null
                      // A sitter can be swapped too, in a drawn round's preview.
                      return swapMode && drawn ? (
                        <SwapPlayer
                          key={id}
                          name={p.name}
                          label={sn(p)}
                          isLeftHanded={p.isLeftHanded}
                          side="left"
                          swapping
                          selected={swapFirst?.playerId === p.id}
                          onTap={() =>
                            handlePlayerTap({
                              slot: {
                                roundIdx: activeRound,
                                matchIdx: null,
                                team: null,
                                playerIdx: si,
                              },
                              playerId: p.id,
                            })
                          }
                        />
                      ) : (
                        <Tag key={id} label={p.name} />
                      )
                    })}
                  </div>
                </Well>
              )}
            </div>
          )}
        </>
      )}

      {display.length === 0 && !isAdmin && (
        <EmptyState icon={<Shuffle />} title="No schedule generated yet" />
      )}
    </div>
  )
}

// No schedule before the lock (EV-D12): it's drawn from the final list.
function DrawOpensNotice({ lockMs }: { lockMs: number | null }) {
  return (
    <AlertBox variant="info">
      The draw opens when registration closes
      {lockMs != null && <>, {lockLabel({ lockMs })}</>}.
    </AlertBox>
  )
}
