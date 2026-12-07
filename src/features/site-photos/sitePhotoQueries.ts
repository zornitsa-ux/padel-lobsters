import { supabase } from '../../supabase'
import type { Json } from '../../lib/database.types'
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

async function fetchStoredSlots(): Promise<Record<string, Json | undefined>> {
  const { data, error } = await supabase.from('settings').select('site_photos').eq('id', 1).single()
  if (error) throw error
  const stored = data?.site_photos
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
}

export async function fetchSitePhotos(): Promise<SitePhotos> {
  return parseSitePhotos({ value: await fetchStoredSlots() })
}

// Reads the slots again right before writing, so saving one slot keeps what
// another admin just saved in a different one.
async function writeSlot({
  slot,
  photo,
}: {
  slot: SitePhotoSlotId
  photo: SitePhoto | null
}): Promise<SitePhoto | undefined> {
  const stored = await fetchStoredSlots()
  const { [slot]: _replaced, ...others } = stored
  const next = photo ? { ...others, [slot]: photo } : others
  const { error } = await supabase.from('settings').upsert({ id: 1, site_photos: next })
  if (error) throw error
  return parseSitePhotos({ value: stored })[slot]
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
    const previous = await writeSlot({ slot, photo })
    await removeFiles({ paths: filesOf({ photo: previous }) })
  } catch (err) {
    await removeFiles({ paths: filesOf({ photo }) })
    throw err
  }
}

export async function saveSitePhotoAlt({
  slot,
  alt,
}: {
  slot: SitePhotoSlotId
  alt: string
}): Promise<void> {
  const current = (await fetchSitePhotos())[slot]
  if (!current) throw new Error('This photo was removed. Reload to see the latest.')
  await writeSlot({ slot, photo: { ...current, alt } })
}

export async function removeSitePhoto({ slot }: { slot: SitePhotoSlotId }): Promise<void> {
  const previous = await writeSlot({ slot, photo: null })
  await removeFiles({ paths: filesOf({ photo: previous }) })
}
