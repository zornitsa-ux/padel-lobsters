import { formatLevel, knownLevel } from '../../lib/level'

export const GROUP_SETTINGS_PATH = '/admin/settings'

/** When this device last asked the player to check their Playtomic level. */
export const playtomicCheckKey = ({ playerId }: { playerId: string | null }) =>
  `lobster_playtomic_check_${playerId}`

// The 30-day "Has your Playtomic level changed?" prompt; no level shows none (D-14).
export const refreshPromptText = ({ level }: { level: number | null | undefined }) => {
  const value = knownLevel({ level })
  return value == null
    ? "It's been a while. You haven't added a Playtomic level yet."
    : `It's been a while. Your level on file is ${formatLevel({ level: value })}.`
}

/** Only https links go into an href on Account: no relative paths or other schemes. */
export const isHttpsLink = (value: string) => /^https:\/\/\S+$/i.test(value.trim())

// The admin-editable settings fields, held as form state in GroupSettingsPage and
// rendered by AdminSection.

export interface SettingsForm {
  whatsappLink: string
  feedbackLink: string
  groupName: string
}

// In-place edit of one padel tip: which row, and its draft text.
export interface EditingTip {
  index: number
  text: string
}

// The profile edit form. Every field is a string because it is bound straight
// to an <input>; playtomicLevel is parsed on save.
export interface ProfileForm {
  name: string
  country: string
  gender: string
  isLeftHanded: boolean
  preferredPosition: string
  playtomicLevel: string
  email: string
  phone: string
  birthday: string
  avatarUrl: string
}
