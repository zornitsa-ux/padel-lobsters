import { z } from 'zod'

// The shared bucket (docs/public-site CONTRACTS C-6). It refuses anything but
// WebP and anything over 2 MB.
export const SITE_IMAGES_BUCKET = 'site-images'
export const SITE_IMAGE_MAX_BYTES = 2 * 1024 * 1024

export const SITE_PHOTOS_PATH = '/admin/site-photos'

/** Longest side in px. `small` for phones and cards, `large` for wide screens. */
export const SITE_PHOTO_SIDES = { small: 800, large: 1600 } as const

export const ALT_MAX_LENGTH = 200

export const SITE_PHOTO_SLOTS = [
  { id: 'group', label: 'Group photo', hint: 'Everyone together after an event.' },
  { id: 'action', label: 'Action photo', hint: 'A rally or a shot, mid-game.' },
  { id: 'social-1', label: 'Social photo 1', hint: 'Off the court: drinks, prizes, a laugh.' },
  { id: 'social-2', label: 'Social photo 2', hint: 'A second moment off the court.' },
] as const

export type SitePhotoSlot = (typeof SITE_PHOTO_SLOTS)[number]
export type SitePhotoSlotId = SitePhotoSlot['id']

export const sitePhotoSchema = z.object({
  small: z.string().min(1),
  large: z.string().min(1),
  alt: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
})

/** `small` and `large` are paths in the bucket; `width` and `height` are the large file's. */
export type SitePhoto = z.infer<typeof sitePhotoSchema>
export type SitePhotos = Partial<Record<SitePhotoSlotId, SitePhoto>>

/** The known slots that hold a well-formed photo. Anything else is left out. */
export function parseSitePhotos({ value }: { value: unknown }): SitePhotos {
  const stored = z.record(z.string(), z.unknown()).safeParse(value)
  if (!stored.success) return {}
  return Object.fromEntries(
    SITE_PHOTO_SLOTS.flatMap(({ id }) => {
      const photo = sitePhotoSchema.safeParse(stored.data[id])
      return photo.success ? [[id, photo.data]] : []
    }),
  )
}

// A new name per upload, so a cached copy of the old photo is never served.
export function sitePhotoPaths({ slot, fileId }: { slot: SitePhotoSlotId; fileId: string }) {
  const base = `site/${slot}/${fileId}`
  return {
    small: `${base}-${SITE_PHOTO_SIDES.small}.webp`,
    large: `${base}-${SITE_PHOTO_SIDES.large}.webp`,
  }
}

// Only what this screen wrote to be read. A database, Storage or network
// error carries raw technical text, which never reaches the admin.
export const saveErrorMessage = ({ err }: { err: unknown }) =>
  err instanceof Error && err.name === 'Error' && err.message
    ? err.message
    : "Couldn't save. Check your connection and try again."

export const cleanAlt = ({ alt }: { alt: string }) => alt.trim().replace(/\s+/g, ' ')
