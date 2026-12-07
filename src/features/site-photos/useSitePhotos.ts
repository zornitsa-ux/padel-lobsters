import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { resizeToWebp } from '../../lib/processImage'
import {
  fetchSitePhotos,
  removeSitePhoto,
  saveSitePhoto,
  saveSitePhotoAlt,
} from './sitePhotoQueries'
import {
  SITE_IMAGE_MAX_BYTES,
  SITE_PHOTO_SIDES,
  cleanAlt,
  type SitePhotoSlotId,
} from './sitePhotos'

const sitePhotosKey = ['settings', 'site-photos'] as const

export function useSitePhotos() {
  return useQuery({ queryKey: sitePhotosKey, queryFn: fetchSitePhotos })
}

/** With a file: resize, upload and point the slot at it. Without: change the alt text only. */
async function saveSlot({
  slot,
  alt,
  file,
}: {
  slot: SitePhotoSlotId
  alt: string
  file: File | null
}): Promise<void> {
  const text = cleanAlt({ alt })
  if (!file) return saveSitePhotoAlt({ slot, alt: text })
  const [small, large] = await resizeToWebp({
    file,
    longestSides: [SITE_PHOTO_SIDES.small, SITE_PHOTO_SIDES.large],
    maxBytes: SITE_IMAGE_MAX_BYTES,
  })
  return saveSitePhoto({ slot, alt: text, small, large })
}

export function useSaveSitePhoto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveSlot,
    onSettled: () => qc.invalidateQueries({ queryKey: sitePhotosKey }),
  })
}

export function useRemoveSitePhoto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: removeSitePhoto,
    onSettled: () => qc.invalidateQueries({ queryKey: sitePhotosKey }),
  })
}
