// A court row while it is being edited in the event form. Numeric fields accept
// strings because they come straight off `<input>` values; they are coerced on
// submit (Tournament.jsx) before reaching `TournamentCourt`.
export interface EventFormCourt {
  name: string
  booked: boolean
}

// Draft state behind EventFormModal: `emptyForm` for a new event, or hydrated
// from a NormalisedTournament when editing — hence the string-or-number fields.
export interface EventFormValues {
  name: string
  date: string
  time: string
  location: string
  maxPlayers: string | number
  duration: string | number
  format: string
  entryMode?: string
  genderMode: string
  courts: EventFormCourt[]
  pricePerPerson: string | number
  tikkieLink: string
  notes: string
}

export const emptyForm: EventFormValues = {
  name: '',
  date: '',
  time: '',
  location: '',
  maxPlayers: '16',
  duration: 90,
  format: 'lobster_matching',
  entryMode: 'individual',
  genderMode: 'mixed',
  courts: [{ name: '', booked: false }],
  pricePerPerson: '',
  tikkieLink: '',
  notes: '',
}
