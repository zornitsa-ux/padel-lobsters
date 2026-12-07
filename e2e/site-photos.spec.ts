import { admin, sql } from './fixtures/db'
import { exifWithGps, gradientPng } from './fixtures/image'
import { SESSION_FILES } from './fixtures/sessions'
import { expect, test } from './fixtures/test'

/* ════════════════════════════════════════════════════════════════════════════
   Site photos (growth G10a): an admin fills a slot and empties it again. The
   one place the real pipeline runs: the browser resizes a generated image to
   WebP without its EXIF and GPS, Storage takes it, and settings names it. Writes the shared settings
   row, so it is tagged @seed-write and leaves the slot as it found it.
   ════════════════════════════════════════════════════════════════════════════ */

test.use({ storageState: SESSION_FILES.admin })

const SLOT = 'social-2'
const ALT = 'A generated gradient, standing in for a photo'
const EXIF_MARKER = 'lobster-exif-marker'

type StoredPhoto = { small: string; large: string; alt: string; width: number; height: number }

async function storedPhoto(): Promise<StoredPhoto | null> {
  const [row] = await sql`select site_photos -> ${SLOT} as photo from settings where id = 1`
  return (row?.photo as StoredPhoto | null) ?? null
}

async function emptySlot() {
  const photo = await storedPhoto()
  if (!photo) return
  await sql`update settings set site_photos = site_photos - ${SLOT} where id = 1`
  await admin.storage.from('site-images').remove([photo.small, photo.large])
}

const publicUrl = (path: string) =>
  admin.storage.from('site-images').getPublicUrl(path).data.publicUrl

test.beforeEach(emptySlot)
test.afterEach(emptySlot)

test('an admin uploads a site photo, then removes it', { tag: '@seed-write' }, async ({ page }) => {
  const source = gradientPng({
    width: 2400,
    height: 1200,
    exif: exifWithGps({ marker: EXIF_MARKER }),
  })
  expect(source.includes(EXIF_MARKER)).toBe(true)

  await page.goto('/admin/site-photos')
  const slot = page.getByRole('region', { name: 'Social photo 2' })
  await expect(slot.getByText('No photo yet')).toBeVisible()

  await slot.getByLabel('Social photo 2 file').setInputFiles({
    name: 'generated.png',
    mimeType: 'image/png',
    buffer: source,
  })
  await expect(slot.getByRole('button', { name: 'Save' })).toBeDisabled()
  await slot.getByLabel('Describe the photo').fill(ALT)
  await slot.getByRole('button', { name: 'Save' }).click()

  await expect.poll(storedPhoto).toMatchObject({ alt: ALT, width: 1600, height: 800 })
  const photo = (await storedPhoto())!
  expect(photo.small).toMatch(/^site\/social-2\/[0-9a-f-]{36}-800\.webp$/)
  expect(photo.large).toMatch(/^site\/social-2\/[0-9a-f-]{36}-1600\.webp$/)
  await expect(slot.getByRole('img', { name: ALT })).toHaveAttribute('src', publicUrl(photo.small))

  // Signed out: no session on this request.
  for (const path of [photo.small, photo.large]) {
    const response = await fetch(publicUrl(path))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(response.headers.get('cache-control')).toContain('max-age=31536000')
    // The source's EXIF (a description and a GPS position) is not in what was stored.
    const stored = Buffer.from(await response.arrayBuffer())
    expect(stored.subarray(8, 12).toString('ascii')).toBe('WEBP')
    expect(stored.includes('EXIF')).toBe(false)
    expect(stored.includes(EXIF_MARKER)).toBe(false)
  }

  await slot.getByRole('button', { name: 'Remove photo' }).click()
  await page
    .getByRole('alertdialog', { name: 'Remove photo?' })
    .getByRole('button', { name: 'Remove' })
    .click()

  await expect.poll(storedPhoto).toBeNull()
  await expect(slot.getByText('No photo yet')).toBeVisible()
  await expect.poll(async () => (await fetch(publicUrl(photo.small))).status).not.toBe(200)
})
