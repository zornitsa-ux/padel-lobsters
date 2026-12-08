// The slots and sizes on their own, without the parsing: the public site's
// function bundle draws from these and stays small.

/** Longest side in px. `small` for phones and cards, `large` for wide screens. */
export const SITE_PHOTO_SIDES = { small: 800, large: 1600 } as const

export const SITE_PHOTO_SLOTS = [
  { id: 'group', label: 'Group photo', hint: 'Everyone together after an event.' },
  { id: 'action', label: 'Action photo', hint: 'A rally or a shot, mid-game.' },
  { id: 'social-1', label: 'Social photo 1', hint: 'Off the court: drinks, prizes, a laugh.' },
  { id: 'social-2', label: 'Social photo 2', hint: 'A second moment off the court.' },
] as const

export type SitePhotoSlot = (typeof SITE_PHOTO_SLOTS)[number]
export type SitePhotoSlotId = SitePhotoSlot['id']
