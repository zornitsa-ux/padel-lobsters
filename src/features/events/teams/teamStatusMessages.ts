import { LIST_CLOSED, registrationMessage } from '../registrationStatusMessages'
import { REGISTRATION_CLOSED_MESSAGE } from '../registrationCloses'
import type {
  CancelMyTeamStatus,
  CancelTeamStatus,
  ChangePartnerStatus,
  PartnerError,
  PromoteTeamStatus,
  RegisterTeamStatus,
  RespondInviteStatus,
} from './teamTypes'

// D-015 copy. We hold spots for complete teams, so a decline cancels the team.
export const COMPLETE_TEAMS_NOTE =
  'We keep spots for complete teams. Your partner needs to accept; if they decline, your team is cancelled and the spots go to the next team on the waitlist.'

// The same rule from the partner's side: they are the one who accepts.
export const partnerAcceptNote = ({ captainName }: { captainName: string }) =>
  `We keep spots for complete teams. Accept to confirm your team with ${captainName}. If you're not playing, the team is cancelled and both spots go to the next team on the waitlist.`

// D-021: the invitee's own acknowledgement, after the captain's consent (D-011).
export const accountCreatedMessage = ({
  requestedByName,
  tournamentName,
  email,
}: {
  requestedByName: string
  tournamentName: string
  email: string
}) =>
  `${requestedByName} created a Padel Lobsters account for you with ${email} to play ${tournamentName} together. Complete your profile and confirm the account is yours.`

export const ACCOUNT_ACKNOWLEDGEMENT_LABEL =
  'This account is mine, and I agree to join Padel Lobsters with these details.'

export const PARTNER_DECLINED_NOTICE = (partnerName: string) =>
  `${partnerName} declined, so your team was cancelled. We keep spots for complete teams. Sign up again with another partner if you'd still like to play.`

// Every spot in an event needs a level (signup revamp S6c), so a member with
// none can't be picked until they set it.
export function partnerNeedsLevelMessage({
  partnerName,
  forAdmin = false,
}: {
  partnerName: string
  forAdmin?: boolean
}) {
  const who = partnerName || 'That player'
  if (forAdmin) return `${who} has no level yet. Enter their level, then try again.`
  return `${who} hasn't set a level yet, so they can't be picked as a partner. Ask them to set it in the app, or pick someone else.`
}

/** A team RPC status in words, naming the partner where the message is about them. */
export function teamStatusMessage({
  map,
  status,
  partnerName,
  forAdmin = false,
}: {
  map: Partial<Record<string, string>>
  status: string
  partnerName: string
  forAdmin?: boolean
}) {
  if (status === 'partner_needs_level') return partnerNeedsLevelMessage({ partnerName, forAdmin })
  return registrationMessage({ map, status })
}

// Every non-success status from the team RPCs (CONTRACTS.md §3) has words, so
// a rejected form or button never looks like it did nothing.

export const PARTNER_ERROR_MESSAGES: Record<PartnerError, string> = {
  invalid_partner: 'Pick a partner other than yourself.',
  partner_not_active: "That player can't be picked as a partner.",
  partner_already_entered: 'That player is already signed up for this event.',
  partner_needs_level: partnerNeedsLevelMessage({ partnerName: '' }),
  consent_required: "Tick the box to confirm you have your partner's permission.",
  invalid_name: "Enter your partner's name.",
  invalid_email: 'Enter a valid email address.',
  invalid_level:
    "Enter the partner's Playtomic level: a number above 0 and up to 7, with at most 2 decimals.",
  email_in_use: 'That email already has an account. Search for them by name instead.',
  partner_cap_reached:
    "You've added 3 new partners today. Ask an admin if you need to add another.",
}

export const REGISTER_TEAM_MESSAGES: Partial<Record<RegisterTeamStatus | 'error', string>> = {
  ...PARTNER_ERROR_MESSAGES,
  error: 'Could not sign your team up. Please try again.',
  already_registered: 'You are already signed up for this event.',
  already_waitlist: 'You are already on the waitlist for this event.',
  not_found: 'This event no longer exists. Refresh and try again.',
  not_team_event: 'This event takes individual signups.',
  tournament_completed: 'This event has already finished.',
  registration_closed: REGISTRATION_CLOSED_MESSAGE,
  captain_not_active: "That player's account isn't active.",
  needs_level: 'Set your level first, then sign your team up.',
  captain_needs_level: 'That captain has no level yet. Enter their level, then try again.',
}

export const CHANGE_PARTNER_MESSAGES: Partial<Record<ChangePartnerStatus | 'error', string>> = {
  ...PARTNER_ERROR_MESSAGES,
  error: 'Could not change your partner. Please try again.',
  not_found: 'That team no longer exists. Refresh and try again.',
  team_cancelled: 'That team has been cancelled.',
  tournament_completed: 'This event has already finished.',
  partner_accepted: 'Your partner has already accepted. Ask an admin to change the team.',
  change_closed: 'Partner changes close 12 hours before the start.',
  same_partner: 'That is already your partner.',
}

export const CANCEL_MY_TEAM_MESSAGES: Partial<Record<CancelMyTeamStatus | 'error', string>> = {
  error: 'Could not cancel your team. Please try again.',
  not_found: 'That team no longer exists. Refresh and try again.',
  team_cancelled: 'That team has already been cancelled.',
  tournament_completed: 'This event has already finished.',
  partner_accepted:
    'Your partner has accepted, so the team is confirmed. You can transfer your spot instead.',
  cancel_closed: 'Cancelling closes 12 hours before the start.',
}

export const RESPOND_INVITE_MESSAGES: Partial<Record<RespondInviteStatus | 'error', string>> = {
  error: 'Could not save your answer. Please try again.',
  not_found: 'This invite is no longer open. The captain may have changed the team.',
  not_pending: "You've already answered this invite.",
  tournament_started: 'This event has already started.',
  account_not_acknowledged: 'Finish setting up your account first.',
  needs_level: 'Set your level first, then accept.',
  registration_closed: 'Teams are fixed 12 hours before the start.',
}

export const CANCEL_TEAM_MESSAGES: Partial<Record<CancelTeamStatus | 'error', string>> = {
  error: 'Could not cancel the team. Please try again.',
  not_found: 'That team no longer exists. Refresh and try again.',
  already_cancelled: 'That team was already cancelled.',
  registration_closed: LIST_CLOSED,
}

export const PROMOTE_TEAM_MESSAGES: Partial<Record<PromoteTeamStatus | 'error', string>> = {
  error: 'Could not confirm the team. Please try again.',
  tournament_full: 'This event is full. Raise the team limit to add another team.',
  not_found: 'That team no longer exists. Refresh and try again.',
  not_waitlisted: 'That team is no longer on the waitlist.',
  already_registered: 'That team is already registered.',
  registration_closed: LIST_CLOSED,
}
