import React from 'react'
import { resultsWithheld } from '../events/resultsPhase'
import { isKingOfTheCourt } from '../events/eventFormat'
import { ranksEntries } from '../events/presets'
import { eventStandings, winnersOf, withPlayers } from '../events/eventStandings'
import { eventClimbers, eventWinner, teamResultLabel } from '../events/kingOfCourt/kotcPlayer'
import type { TeamResultsByEvent } from '../events/kingOfCourt/kotcPlayer'
import BiggestClimberLine from '../events/kingOfCourt/BiggestClimberLine'
import { Button } from '../../components/ui/Button'
import type { Player, NormalisedTournament } from '../../lib/normalise'
import type { NormalisedMatch } from '../events/matchQueries'
import type { NormalisedRegistration } from '../events/registrationQueries'

// Only the fields this banner reads, so callers can pass a full
// NormalisedTournament / Player without the component claiming to depend on
// the rest of those shapes.
type CompletedTournament = Pick<
  NormalisedTournament,
  'id' | 'name' | 'status' | 'resultsSharedAt' | 'format'
>
type BannerPlayer = Pick<Player, 'id' | 'name'>

// Generic over the tournament type so `onNavigate` hands the caller back the
// same object it passed in, not the narrowed subset this component reads.
interface RecentlyCompletedBannersProps<T extends CompletedTournament> {
  recentlyCompleted: T[]
  getTournamentMatches: (id: string) => NormalisedMatch[]
  getTournamentRegistrations: (id: string) => NormalisedRegistration[]
  players: BannerPlayer[]
  /** King of the Court events rank teams, not match scores. Null while loading. */
  teamResults: TeamResultsByEvent | null
  isAdmin: boolean
  onNavigate: (page: string, tournament: NoInfer<T>) => void
}

// ── Recently completed — see results ──────────────────── */
// Loops over tournaments completed in the last 48 hours and renders
// a celebratory "Tournament Complete!" tile linking to scores.
export default function RecentlyCompletedBanners<T extends CompletedTournament>({
  recentlyCompleted,
  getTournamentMatches,
  getTournamentRegistrations,
  players,
  teamResults,
  isAdmin,
  onNavigate,
}: RecentlyCompletedBannersProps<T>) {
  if (!recentlyCompleted || recentlyCompleted.length === 0) return null
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? ''
  return (
    <>
      {recentlyCompleted.map((t) => {
        // Signup only has no results to celebrate (EV-D9).
        if (!ranksEntries(t)) return null
        if (isKingOfTheCourt(t)) {
          // Held back while loading, so it never offers the no-standings link first.
          if (!teamResults) return null
          const results = teamResults.get(t.id)
          const winner = eventWinner({ results })
          const climbers = eventClimbers({ results })
          return (
            <CompletedBanner
              key={t.id}
              name={t.name}
              line={
                winner && (
                  <>
                    🥇 Winners:{' '}
                    <span className="font-bold">{teamResultLabel({ result: winner, nameOf })}</span>
                    {climbers.length > 0 && (
                      <span className="block">
                        <BiggestClimberLine
                          labels={climbers.map((result) => teamResultLabel({ result, nameOf }))}
                          detail={`↑${climbers[0].move!.gained}`}
                        />
                      </span>
                    )}
                  </>
                )
              }
              actionLabel={winner ? 'See Full Results' : 'View Event'}
              onAction={() => onNavigate(winner ? 'scores' : 'registration', t)}
            />
          )
        }

        // D-029: winner name is exactly the spoiler the reveal gate protects —
        // players already saw their own match scores live, so only the final
        // "who won" line is withheld here.
        const withheld = resultsWithheld({ tournament: t, isAdmin })
        // A shared first place names everyone on it (C-14); a winner whose
        // account is gone is left out rather than replaced by the runner-up.
        const winners = withPlayers({
          standings: winnersOf({
            standings: eventStandings({
              tournamentId: t.id,
              format: t.format,
              matches: getTournamentMatches(t.id),
              registrations: getTournamentRegistrations(t.id),
            }),
          }),
          players,
        })

        return (
          <CompletedBanner
            key={t.id}
            name={t.name}
            line={
              withheld
                ? 'Results pending — check back soon!'
                : winners.length > 0 && (
                    <>
                      🥇 {winners.length > 1 ? 'Winners' : 'Winner'}:{' '}
                      <span className="font-bold">
                        {winners.map((w) => w.player.name).join(' & ')}
                      </span>
                    </>
                  )
            }
            actionLabel={withheld ? 'View Matches' : 'See Full Results'}
            onAction={() => onNavigate('scores', t)}
          />
        )
      })}
    </>
  )
}

function CompletedBanner({
  name,
  line,
  actionLabel,
  onAction,
}: {
  name: string
  line: React.ReactNode
  actionLabel: string
  onAction: () => void
}) {
  return (
    <div className="bg-celebrate rounded-2xl p-4 text-white">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-lg">🏆</span>
        <p className="text-xs font-bold uppercase tracking-wide opacity-80">Tournament Complete!</p>
      </div>
      <h3 className="font-bold text-base mb-0.5">{name}</h3>
      {line && <p className="text-sm opacity-90 mb-3">{line}</p>}
      <Button variant="on-dark" fullWidth onClick={onAction}>
        {actionLabel}
      </Button>
    </div>
  )
}
