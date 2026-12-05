// Per-player stats live in ../lib/playerStats so Dashboard.jsx and
// Players.jsx share a single source of truth — see imports above.

// Shape of the add/edit player form state. `playtomicLevel` stays a string
// while the number input is being typed and is parsed at submit-time.
export interface PlayerFormState {
  firstName: string
  lastName: string
  name: string
  email: string
  phone: string
  playtomicLevel: string | number
  gender: string
  isLeftHanded: boolean
  country: string
  avatarUrl: string
  birthday: string
  preferredPosition: string
}

export const emptyForm: PlayerFormState = {
  // New registrations split First / Last into separate inputs. The combined
  // value gets written back into `name` at submit-time so the DB schema
  // stays unchanged. Existing players get their `name` split on edit
  // (first word → firstName, rest → lastName); admins can manually tidy
  // legacy one-word names if they want.
  firstName: '',
  lastName: '',
  name: '',
  email: '',
  phone: '',
  playtomicLevel: '',
  gender: '',
  isLeftHanded: false,
  country: '',
  avatarUrl: '',
  birthday: '',
  preferredPosition: '',
}

// Country data and picker imported from ./CountryPicker
