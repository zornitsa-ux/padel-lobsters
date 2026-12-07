import { supabase } from '../../supabase'
import type { Json } from '../../lib/database.types'
import { errorCode } from '../../lib/errors'
import type { WebpImage } from '../../lib/processImage'
import {
  SITE_IMAGES_BUCKET,
  parseSitePhotos,
  sitePhotoPaths,
  type SitePhoto,
  type SitePhotoSlotId,
  type SitePhotos,
} from './sitePhotos'

// File names never repeat, so a browser may keep a photo for a year.
const CACHE_SECONDS = '31536000'

const bucket = () => supabase.storage.from(SITE_IMAGES_BUCKET)

export const sitePhotoUrl = ({ path }: { path: string }) =>
  bucket().getPublicUrl(path).data.publicUrl

export async function fetchSitePhotos(): Promise<SitePhotos> {
  const { data, error } = await supabase
    .from('settings')
    .select('site_photos')
    .eq('id', 1)
    .maybeSingle()
  if (error) throw error
  return parseSitePhotos({ value: data?.site_photos })
}

// One statement in the database, so saving a slot can't undo another save.
// Resolves to the photo it replaced.
async function writeSlot({
  slot,
  photo,
}: {
  slot: SitePhotoSlotId
  photo: SitePhoto | null
}): Promise<SitePhoto | undefined> {
  const { data, error } = await supabase.rpc('set_site_photo', {
    input_slot: slot,
    // Sent as SQL null to empty the slot; the generated type only knows Json.
    input_photo: photo as unknown as Json,
  })
  if (error) throw error
  return parseSitePhotos({ value: { [slot]: data } })[slot]
}

async function uploadFile({ path, blob }: { path: string; blob: Blob }): Promise<void> {
  const { error } = await bucket().upload(path, blob, {
    contentType: 'image/webp',
    cacheControl: CACHE_SECONDS,
  })
  if (error) throw error
}

// Clean-up after the write that matters: a file left behind costs a little
// space and shows nowhere, so a failure here is logged, not thrown.
async function removeFiles({ paths }: { paths: string[] }): Promise<void> {
  if (paths.length === 0) return
  const { error } = await bucket().remove(paths)
  if (error) console.error('site photo clean-up failed:', error)
}

const filesOf = ({ photo }: { photo?: SitePhoto }) => (photo ? [photo.small, photo.large] : [])

// Supabase answers a refused write with a code. No code means no answer (a
// dropped connection), and the write may have gone through.
const wasRefused = (err: unknown) => !!errorCode(err)

export async function saveSitePhoto({
  slot,
  alt,
  small,
  large,
}: {
  slot: SitePhotoSlotId
  alt: string
  small: WebpImage
  large: WebpImage
}): Promise<void> {
  const paths = sitePhotoPaths({ slot, fileId: crypto.randomUUID() })
  const photo: SitePhoto = { ...paths, alt, width: large.width, height: large.height }
  try {
    await uploadFile({ path: paths.small, blob: small.blob })
    await uploadFile({ path: paths.large, blob: large.blob })
  } catch (err) {
    await removeFiles({ paths: filesOf({ photo }) })
    throw err
  }
  const previous = await writeSlot({ slot, photo }).catch(async (err) => {
    // Only when the slot surely doesn't name the new files: deleting them
    // after a write that went through would leave a broken photo on the site.
    if (wasRefused(err)) await removeFiles({ paths: filesOf({ photo }) })
    throw err
  })
  await removeFiles({ paths: filesOf({ photo: previous }) })
}

export async function saveSitePhotoAlt({
  slot,
  alt,
}: {
  slot: SitePhotoSlotId
  alt: string
}): Promise<void> {
  const { data: found, error } = await supabase.rpc('set_site_photo_alt', {
    input_slot: slot,
    input_alt: alt,
  })
  if (error) throw error
  if (!found) throw new Error('This photo was removed. Reload to see the latest.')
}

export async function removeSitePhoto({ slot }: { slot: SitePhotoSlotId }): Promise<void> {
  const previous = await writeSlot({ slot, photo: null })
  await removeFiles({ paths: filesOf({ photo: previous }) })
}
