import { useState } from 'react'
import { useRegistrationActions } from '../useRegistrations'
import { NEEDS_LEVEL } from '../../levelling/levellingQueries'
import { useNeedsLevelling, useRefreshLevelling } from '../../levelling/useMyLevelling'
import { REGISTRATION_CLOSED_MESSAGE } from '../registrationCloses'

export const SELF_REGISTER_ERROR = 'Could not sign you up. Please try again.'
export const SELF_REGISTER_NEEDS_LEVEL = 'Set your level first, then you can register.'

/**
 * A player signing themselves up, shared by the Info tab's JoinEventCard and
 * /me's RegistrationCard — the two surfaces that offer the same button.
 *
 * The error handling is the reason this is a hook rather than two inline
 * handlers: `registerPlayer` swallows the Postgres error and reports
 * status 'error', so a null `regId` is the only signal that an RLS denial or a
 * dropped connection failed the call. Both callers previously ignored the
 * result and left the player looking at an unchanged "You haven't signed up
 * yet".
 *
 * A double-tap is not an error: the second call finds the row the first one
 * created and returns 'already_registered' / 'already_waitlist' with its id.
 *
 * `needsLevelling` swaps Register for the levelling card. A stale page that still
 * offered Register gets `needs_level` from the gate; re-reading the gate shows the card.
 */
export function useSelfRegister({
  tournamentId,
  playerId,
}: {
  tournamentId: string | null | undefined
  playerId: string | null
}) {
  const { registerPlayer } = useRegistrationActions()
  const { needsLevelling } = useNeedsLevelling()
  const refreshLevelling = useRefreshLevelling()
  const [registering, setRegistering] = useState(false)
  const [error, setError] = useState('')

  const register = async () => {
    if (!tournamentId || !playerId) return
    setRegistering(true)
    setError('')
    try {
      const { regId, status } = await registerPlayer(tournamentId, playerId)
      if (status === NEEDS_LEVEL) {
        // The card replaces Register once the gate re-reads; the message covers a failed re-read.
        setError(SELF_REGISTER_NEEDS_LEVEL)
        refreshLevelling()
      } else if (status === 'registration_closed') setError(REGISTRATION_CLOSED_MESSAGE)
      // A null regId is the failure signal — see the note above.
      else if (!regId) setError(SELF_REGISTER_ERROR)
    } finally {
      setRegistering(false)
    }
  }

  return { register, registering, error, needsLevelling }
}
