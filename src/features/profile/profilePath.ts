// Profile routes (profile-revamp C-6). Every link to a player's profile goes through `profilePath`.

export const OWN_PROFILE_PATH = '/account/profile'

export const profilePath = ({
  playerId,
  ownId,
}: {
  playerId: string | number
  ownId: string | null | undefined
}): string =>
  ownId != null && String(playerId) === ownId
    ? OWN_PROFILE_PATH
    : `/community/${encodeURIComponent(String(playerId))}`
