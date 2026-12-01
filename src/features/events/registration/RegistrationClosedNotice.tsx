import { Lock } from 'lucide-react'
import { AlertBox } from '../../../components/ui/AlertBox'
import { REGISTRATION_CLOSED_MESSAGE } from '../registrationCloses'

/** In place of a signup, or a place on the waitlist, once the list is locked (EV-D12). */
export default function RegistrationClosedNotice() {
  return <AlertBox variant="info" icon={<Lock />} title={REGISTRATION_CLOSED_MESSAGE} />
}
