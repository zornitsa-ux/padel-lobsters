// Stands in for src/features/profile/firstEventPlayers in screen tests that mock their data hooks.
// Nobody is at their first event.
export const useFirstEventPlayers = () => ({
  isFirstTimer: () => false,
  isNewAt: () => false,
  eventIds: () => [],
})
