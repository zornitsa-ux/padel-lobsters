// The record's words, shared by your profile and someone else's. Pure.

import type { EventPreset } from '../events/presets'
import type { EntryResult, WinLoss } from './playerRecord'
import type { LeagueFurthest } from './leagueRecord'

export const FORMAT_NAMES: Record<EventPreset['id'], string> = {
  americano: 'Americano',
  mexicano: 'Mexicano',
  king_of_the_court: 'King of the Court',
  signup_only: 'Other',
}

const FURTHEST: Record<LeagueFurthest, string> = {
  group: 'Group stage',
  silver_semi: 'Silver semi',
  silver_final: 'Silver final',
  gold_semi: 'Gold semi',
  gold_final: 'Gold final',
  champion: 'Champions',
}

export const furthestLabel = ({ furthest }: { furthest: LeagueFurthest }) => FURTHEST[furthest]

export const ordinal = ({ n }: { n: number }) => {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

export const placeLabel = ({ place, of }: { place: number; of: number }) =>
  `${ordinal({ n: place })} of ${of}`

export const winLossLabel = ({ won, lost, draws }: WinLoss) =>
  `${won}W ${lost}L${draws > 0 ? ` ${draws}D` : ''}`

export const matchCount = ({ won, lost, draws }: WinLoss) => won + lost + draws

/** "2nd of 12 · 3W 2L", or "Played" when there is neither a place nor a match. */
export const resultLabel = ({ result }: { result: EntryResult }) => {
  const parts = [
    result.kind === 'placed' ? placeLabel(result) : null,
    matchCount(result) > 0 ? winLossLabel(result) : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Played'
}

export const winRate = (record: WinLoss) => {
  const total = matchCount(record)
  return total === 0 ? null : Math.round((record.won / total) * 100)
}

/** "Fri 12 Dec" for a "YYYY-MM-DD" date, read as local midnight. '' when there is none. */
export const eventDay = ({ date }: { date: string }) =>
  date
    ? new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : ''

export const sideLabel = ({ position }: { position: string }) =>
  position === 'left' || position === 'drive'
    ? 'Left side'
    : position === 'right' || position === 'reves'
      ? 'Right side'
      : position
        ? 'Both sides'
        : null

export const memberSince = ({ createdAt }: { createdAt: string | null | undefined }) =>
  createdAt
    ? `Member since ${new Date(createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`
    : null
