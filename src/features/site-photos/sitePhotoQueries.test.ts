import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockSupabase } from '../../test/mockSupabase'

const h = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('../../supabase', () =>
  mockSupabase({
    rpc: h.rpc,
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
const base = 'site/group/11111111-1111-4111-8111-111111111111'
const fresh = [`${base}-800.webp`, `${base}-1600.webp`]

beforeEach(() => {
  h.upload.mockReset().mockResolvedValue({ error: null })
  h.remove.mockReset().mockResolvedValue({ error: null })
  h.rpc.mockReset().mockResolvedValue({ data: old, error: null })
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-4111-8111-111111111111')
})

describe('saveSitePhoto', () => {
  it('uploads both sizes under a new name, points the slot at them, then drops the old files', async () => {
    await saveSitePhoto({ slot: 'group', alt: 'New', small, large })

    const options = { contentType: 'image/webp', cacheControl: '31536000' }
    expect(h.upload.mock.calls).toEqual([
      [fresh[0], small.blob, options],
      [fresh[1], large.blob, options],
    ])
    expect(h.rpc).toHaveBeenCalledWith('set_site_photo', {
      input_slot: 'group',
      input_photo: { small: fresh[0], large: fresh[1], alt: 'New', width: 1600, height: 1200 },
    })
    expect(h.remove.mock.calls).toEqual([[[old.small, old.large]]])
  })

  it('deletes nothing when the slot was empty', async () => {
    h.rpc.mockResolvedValue({ data: null, error: null })

    await saveSitePhoto({ slot: 'group', alt: 'New', small, large })

    expect(h.remove).not.toHaveBeenCalled()
  })

  it('removes the new files when the database refuses the write', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } })

    await expect(saveSitePhoto({ slot: 'group', alt: 'New', small, large })).rejects.toMatchObject({
      message: 'denied',
    })
    expect(h.remove.mock.calls).toEqual([[fresh]])
  })

  it('keeps the new files when the write got no answer: it may have gone through', async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: '', message: 'Failed to fetch' } })

    await expect(saveSitePhoto({ slot: 'group', alt: 'New', small, large })).rejects.toMatchObject({
      message: 'Failed to fetch',
    })
    expect(h.remove).not.toHaveBeenCalled()
  })

  it('leaves the slot alone and removes what it uploaded when an upload fails', async () => {
    h.upload
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('too big') })

    await expect(saveSitePhoto({ slot: 'group', alt: 'New', small, large })).rejects.toThrow(
      'too big',
    )
    expect(h.rpc).not.toHaveBeenCalled()
    expect(h.remove.mock.calls).toEqual([[fresh]])
  })
})

describe('saveSitePhotoAlt', () => {
  it('changes the description and leaves the files alone', async () => {
    h.rpc.mockResolvedValue({ data: true, error: null })

    await saveSitePhotoAlt({ slot: 'group', alt: 'Better' })

    expect(h.rpc).toHaveBeenCalledWith('set_site_photo_alt', {
      input_slot: 'group',
      input_alt: 'Better',
    })
    expect(h.upload).not.toHaveBeenCalled()
    expect(h.remove).not.toHaveBeenCalled()
  })

  it('refuses when the photo is gone', async () => {
    h.rpc.mockResolvedValue({ data: false, error: null })

    await expect(saveSitePhotoAlt({ slot: 'social-1', alt: 'Better' })).rejects.toThrow(/removed/)
  })
})

describe('removeSitePhoto', () => {
  it('empties the slot, then deletes its files', async () => {
    await removeSitePhoto({ slot: 'group' })

    expect(h.rpc).toHaveBeenCalledWith('set_site_photo', { input_slot: 'group', input_photo: null })
    expect(h.remove.mock.calls).toEqual([[[old.small, old.large]]])
  })
})

describe('sitePhotoUrl', () => {
  it('is the public URL of the path', () => {
    expect(sitePhotoUrl({ path: old.small })).toBe(`https://cdn.test/${old.small}`)
  })
})
