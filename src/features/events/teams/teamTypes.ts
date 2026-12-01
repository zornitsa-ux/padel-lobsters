import type { NormalisedRegistration } from '../../../lib/normalise'
import type { EventPreset } from '../presets'

// Contracts: docs/team-events/CONTRACTS.md §4. Status unions mirror the RPCs'
// status values exactly.

export type { EntryMode } from '../../../lib/normalise'
export type EventFormat = EventPreset['format']

export interface EventTeam {
  id: string
  tournamentId: string
  captainId: string
  seed: number | null
  finalRank: number | null
  createdAt: string
  cancelledAt: string | null
  cancelledReason: TeamCancelReason | null
}

export type TeamCancelReason =
  | 'partner_declined'
  | 'captain_cancelled'
  | 'admin_cancelled'
  | 'account_deleted'

export interface TeamEntry {
  team: EventTeam
  status: 'registered' | 'waitlist'
  captain: NormalisedRegistration
  partner: NormalisedRegistration
  // D-015: false until the partner accepts. Until then the captain can swap or
  // cancel; afterwards each player can only transfer their own spot.
  confirmed: boolean
}

export interface NewPartnerInput {
  name: string
  email: string
  /** As typed: create_partner_player reads it with the shared rule (C-8). */
  playtomicLevel: string
}

export type PartnerChoice =
  | { kind: 'member'; playerId: string }
  | { kind: 'new'; partner: NewPartnerInput; consent: boolean }

export type NewPartnerError =
  | 'consent_required'
  | 'invalid_name'
  | 'invalid_email'
  | 'invalid_level'
  | 'email_in_use'
  | 'partner_cap_reached'

export type PartnerError =
  | 'invalid_partner'
  | 'partner_not_active'
  | 'partner_already_entered'
  | 'partner_needs_level'
  | NewPartnerError

export type RegisterTeamStatus =
  | 'registered'
  | 'waitlist'
  | 'already_registered'
  | 'already_waitlist'
  | 'not_found'
  | 'not_team_event'
  | 'tournament_completed'
  | 'registration_closed'
  | 'captain_not_active'
  | 'needs_level'
  | 'captain_needs_level'
  | PartnerError

export type ChangePartnerStatus =
  | 'changed'
  | 'not_found'
  | 'team_cancelled'
  | 'tournament_completed'
  | 'partner_accepted'
  | 'change_closed'
  | 'same_partner'
  | PartnerError

export type CancelMyTeamStatus =
  | 'cancelled'
  | 'not_found'
  | 'team_cancelled'
  | 'tournament_completed'
  | 'partner_accepted'
  | 'cancel_closed'

export type RespondInviteStatus =
  | 'accepted'
  | 'declined'
  | 'not_found'
  | 'not_pending'
  | 'tournament_started'
  | 'account_not_acknowledged'
  | 'needs_level'
  | 'registration_closed'

export interface TeamInvite {
  teamId: string
  tournamentId: string
  tournamentName: string
  tournamentDate: string | null
  tournamentTime: string | null
  captainId: string
  captainName: string
  teamStatus: 'registered' | 'waitlist'
  accountCreatedByCaptain: boolean
}

// A captain-created account (D-021). Null for everyone else.
export interface AccountSetup {
  requestedByName: string
  tournamentName: string
  acknowledged: boolean
}

export type AcknowledgeAccountStatus = 'ok' | 'not_needed'

export type NewPartnerEmailStatus = 'ok' | 'invalid_email' | 'email_in_use'

export type CancelTeamStatus =
  | 'cancelled'
  | 'already_cancelled'
  | 'not_found'
  | 'registration_closed'

export type PromoteTeamStatus =
  | 'promoted'
  | 'already_registered'
  | 'not_waitlisted'
  | 'tournament_full'
  | 'not_found'
  | 'registration_closed'

export interface PartnerInvite {
  playerId: string
  tournamentId: string
  playerName: string
  email: string | null
  requestedBy: string
  consentConfirmedAt: string
  createdAt: string
  invitedAt: string | null
  invitedBy: string | null
  lastSignInAt: string | null
  hasActiveRegistration: boolean
}
