import { vi } from 'vitest'
import type { SitePhotos } from '../features/site-photos/sitePhotos'

// Stands in for src/features/site-photos/useSitePhotos in screen tests that mock their data hooks.
// Set `sitePhotosMock.photos` for the slots a test needs; the two writes resolve.
export const sitePhotosMock = {
  photos: {} as SitePhotos,
  save: vi.fn(async (_input: unknown) => undefined),
  remove: vi.fn(async (_input: unknown) => undefined),
}

export const useSitePhotos = () => ({ data: sitePhotosMock.photos, isError: false })
export const useSaveSitePhoto = () => ({ mutateAsync: sitePhotosMock.save })
export const useRemoveSitePhoto = () => ({ mutateAsync: sitePhotosMock.remove })
