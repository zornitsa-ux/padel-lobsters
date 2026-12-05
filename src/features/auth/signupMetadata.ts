import { typedLevel } from '../../lib/level'
import { NO_SIGNUP_SOURCE, signupSourceMetadata, type SignupSourceAnswer } from './signupSource'

export interface SignupProfile {
  name: string
  phone: string
  playtomicLevel: string
  gender: string
  isLeftHanded: boolean
  country: string
  birthday: string
  preferredPosition: string
}

// Pin-auth C-2's keys, without those profile-revamp C-8 dropped, all strings,
// plus signup-revamp C-5's two optional keys. No email and no avatar_url.
export function buildSignupMetadata({
  profile,
  source = NO_SIGNUP_SOURCE,
}: {
  profile: SignupProfile
  source?: SignupSourceAnswer
}) {
  return {
    name: profile.name.trim(),
    phone: profile.phone.trim(),
    playtomic_level: typedLevel({ value: profile.playtomicLevel }),
    gender: profile.gender,
    is_left_handed: String(profile.isLeftHanded),
    country: profile.country,
    birthday: profile.birthday,
    preferred_position: profile.preferredPosition,
    ...signupSourceMetadata({ answer: source }),
  }
}
