import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const h = vi.hoisted(() => ({
  stored: {} as Record<string, unknown>,
  upload: vi.fn(),
  remove: vi.fn(),
  upsert: vi.fn(),
}))

vi.mock('../../supabase', () =>
  mockSupabase({
    from: () => ({
      select: () => ({
        eq: () => ({ single: async () => ({ data: { site_photos: h.stored }, error: null }) }),
      }),
      upsert: h.upsert,
    }),
    storage: {
      from: () => ({
        upload: h.upload,
        remove: h.remove,
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.test/${path}` } }),
      }),
    },
  }),
)

const { removeSitePhoto, saveSitePhoto, saveSitePhotoAlt, sitePhotoUrl } =
  await import('./sitePhotoQueries')

const webp = ({ width, height }: { width: number; height: number }) => ({
  blob: new Blob(['x'], { type: 'image/webp' }),
  width,
  height,
})
const small = webp({ width: 800, height: 600 })
const large = webp({ width: 1600, height: 1200 })

const old = {
  small: 'site/group/old-800.webp',
  large: 'site/group/old-1600.webp',
  alt: 'Old',
  width: 1600,
  height: 900,
}
const action = { ...old, small: 'site/action/a-800.webp', large: 'site/action/a-1600.webp' }

beforeEach(() => {
  h.stored = { group: old, action }
  h.upload.mockReset().mockResolvedValue({ error: null })
  h.remove.mockReset().mockResolvedValue({ error: null })
  h.upsert.mockReset().mockResolvedValue({ error: null })
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-4111-8111-111111111111')
})

describe('saveSitePhoto', () => {
  it('uploads both sizes under a new name, points the slot at them, then drops the old files', async () => {
    await saveSitePhoto({ slot: 'group', alt: 'New', small, large })

    const base = 'site/group/11111111-1111-4111-8111-111111111111'
    expect(h.upload.mock.calls.map(([path, blob, options]) => [path, blob, options])).toEqual([
      [`${base}-800.webp`, small.blob, { contentType: 'image/webp', cacheControl: '31536000' }],
      [`${base}-1600.webp`, large.blob, { contentType: 'image/webp', cacheControl: '31536000' }],
    ])
    expect(h.upsert).toHaveBeenCalledWith({
      id: 1,
      site_photos: {
        action,
        group: {
          small: `${base}-800.webp`,
          large: `${base}-1600.webp`,
          alt: 'New',
          width: 1600,
          height: 1200,
        },
      },
    })
    expect(h.remove.mock.calls).toEqual([[[old.small, old.large]]])
  })

  it('removes the new files and keeps the old ones when the settings write fails', async () => {
    h.upsert.mockResolvedValue({ error: new Error('denied') })

    await expect(saveSitePhoto({ slot: 'group', alt: 'New', small, large })).rejects.toThrow(
      'denied',
    )

    const base = 'site/group/11111111-1111-4111-8111-111111111111'
    expect(h.remove.mock.calls).toEqual([[[`${base}-800.webp`, `${base}-1600.webp`]]])
  })

  it('writes nothing to settings when an upload fails', async () => {
    h.upload
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('too big') })

    await expect(saveSitePhoto({ slot: 'group', alt: 'New', small, large })).rejects.toThrow(
      'too big',
    )
    expect(h.upsert).not.toHaveBeenCalled()
  })
})

describe('saveSitePhotoAlt', () => {
  it('changes the description and leaves the files alone', async () => {
    await saveSitePhotoAlt({ slot: 'group', alt: 'Better' })

    expect(h.upsert).toHaveBeenCalledWith({
      id: 1,
      site_photos: { action, group: { ...old, alt: 'Better' } },
    })
    expect(h.upload).not.toHaveBeenCalled()
    expect(h.remove).not.toHaveBeenCalled()
  })

  it('refuses when the photo is gone', async () => {
    await expect(saveSitePhotoAlt({ slot: 'social-1', alt: 'Better' })).rejects.toThrow(/removed/)
    expect(h.upsert).not.toHaveBeenCalled()
  })
})

describe('removeSitePhoto', () => {
  it('empties the slot, then deletes its files', async () => {
    await removeSitePhoto({ slot: 'group' })

    expect(h.upsert).toHaveBeenCalledWith({ id: 1, site_photos: { action } })
    expect(h.remove.mock.calls).toEqual([[[old.small, old.large]]])
  })
})

describe('sitePhotoUrl', () => {
  it('is the public URL of the path', () => {
    expect(sitePhotoUrl({ path: old.small })).toBe(`https://cdn.test/${old.small}`)
  })
})
