import { REGISTRATION_CLOSED_MESSAGE } from '../registrationCloses'

/** In place of a signup once the list is locked (EV-D12). */
export default function RegistrationClosedNotice() {
  return (
    <div className="card">
      <p className="text-sm text-lob-muted">{REGISTRATION_CLOSED_MESSAGE}</p>
    </div>
  )
}
