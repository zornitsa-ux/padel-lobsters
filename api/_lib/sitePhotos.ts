import {
  SITE_IMAGES_BUCKET,
  parseSitePhotos,
  type SitePhotos,
} from '../../src/features/site-photos/sitePhotos.js'
import { readPublicRows } from './publicRead.js'

/** A file's address in the public bucket (CONTRACTS C-6). */
export const sitePhotoUrl = ({
  supabaseUrl,
  path,
}: {
  supabaseUrl: string
  path: string
}): string =>
  `${supabaseUrl}/storage/v1/object/public/${SITE_IMAGES_BUCKET}/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`

/** The filled photo slots, as a signed-out visitor reads them. Null when the read fails. */
export async function readSitePhotos({
  supabaseUrl,
  anonKey,
}: {
  supabaseUrl: string
  anonKey: string
}): Promise<SitePhotos | null> {
  try {
    const rows = await readPublicRows({
      supabaseUrl,
      anonKey,
      query: 'settings?select=site_photos&id=eq.1',
    })
    if (!Array.isArray(rows)) return null
    return parseSitePhotos({
      value: (rows[0] as { site_photos?: unknown } | undefined)?.site_photos,
    })
  } catch (error) {
    console.error('site: photos read failed', error)
    return null
  }
}
