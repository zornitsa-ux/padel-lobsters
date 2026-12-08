import { describe, expect, it } from 'vitest'
import type { SitePhotos } from '../features/site-photos/sitePhotos'
import { arrangeWall, renderPhotoWall, sizesFor, smallWidth } from './PhotoWall'

const photo = ({
  name,
  width = 1600,
  height = 1067,
}: {
  name: string
  width?: number
  height?: number
}) => ({
  small: `site/${name}/x-800.webp`,
  large: `site/${name}/x-1600.webp`,
  alt: `${name} alt`,
  width,
  height,
})

const ALL: SitePhotos = {
  group: photo({ name: 'group' }),
  action: photo({ name: 'action' }),
  'social-1': photo({ name: 'social-1' }),
  'social-2': photo({ name: 'social-2' }),
}

const urlFor = ({ path }: { path: string }) => `https://files.example/${path}`
const render = ({ photos }: { photos: SitePhotos }) => renderPhotoWall({ photos, urlFor })
const images = ({ html }: { html: string }) => html.match(/<img[^>]*>/g) ?? []
const alts = ({ photos }: { photos: SitePhotos }) => {
  const { lead, row } = arrangeWall({ photos })
  return { lead: lead?.alt, row: row.map(({ alt }) => alt) }
}

describe('arrangeWall', () => {
  it('leads with the group photo and rows the other three', () => {
    expect(alts({ photos: ALL })).toEqual({
      lead: 'group alt',
      row: ['action alt', 'social-1 alt', 'social-2 alt'],
    })
  })

  it('shows the group photo alone, with no row', () => {
    expect(alts({ photos: { group: ALL.group } })).toEqual({ lead: 'group alt', row: [] })
  })

  it('rows the others on their own when the group photo is missing', () => {
    const { group: _group, ...others } = ALL
    expect(alts({ photos: others })).toEqual({
      lead: undefined,
      row: ['action alt', 'social-1 alt', 'social-2 alt'],
    })
  })

  it('leads with a photo that is the only one', () => {
    expect(alts({ photos: { 'social-2': ALL['social-2'] } })).toEqual({
      lead: 'social-2 alt',
      row: [],
    })
  })

  it('keeps the group photo full width over a single other photo', () => {
    expect(alts({ photos: { group: ALL.group, action: ALL.action } })).toEqual({
      lead: 'group alt',
      row: ['action alt'],
    })
  })
})

describe('renderPhotoWall', () => {
  it('draws nothing without photos', () => {
    expect(render({ photos: {} })).toBe('')
  })

  it('draws all four, each sized, lazy and with its own alt', () => {
    const imgs = images({ html: render({ photos: ALL }) })
    expect(imgs).toHaveLength(4)
    for (const img of imgs) {
      expect(img).toContain('width="1600" height="1067"')
      expect(img).toContain('loading="lazy"')
      expect(img).toContain('data-photo=""')
    }
    expect(imgs[0]).toContain('alt="group alt"')
    expect(imgs[3]).toContain('alt="social-2 alt"')
  })

  it('offers the small and large files by their real widths', () => {
    const [lead, first] = images({ html: render({ photos: ALL }) })
    expect(lead).toContain('src="https://files.example/site/group/x-800.webp"')
    expect(lead).toMatch(
      /srcset="https:\/\/files\.example\/site\/group\/x-800\.webp 800w, https:\/\/files\.example\/site\/group\/x-1600\.webp 1600w"/i,
    )
    expect(lead).toContain(`sizes="${sizesFor({ count: 1 })}"`)
    expect(first).toContain(`sizes="${sizesFor({ count: 3 })}"`)
  })

  it('has no row when the group photo is alone', () => {
    const html = render({ photos: { group: ALL.group } })
    expect(images({ html })).toHaveLength(1)
    expect(html).not.toContain('flex')
  })

  it('has only the row when the group photo is missing', () => {
    const { group: _group, ...others } = ALL
    const html = render({ photos: others })
    expect(images({ html })).toHaveLength(3)
    expect(html).not.toContain('group alt')
    expect(html).not.toContain('h-auto')
  })

  it('crops an upright lead photo instead of drawing it at its own shape', () => {
    const html = render({ photos: { group: photo({ name: 'group', width: 1200, height: 1600 }) } })
    expect(html).toContain('object-cover')
    expect(html).not.toContain('h-auto')
  })

  it('offers one file for a photo too small to have two sizes', () => {
    const html = render({ photos: { group: photo({ name: 'group', width: 640, height: 480 }) } })
    expect(html).not.toMatch(/srcset/i)
    expect(html).toContain('width="640" height="480"')
  })
})

describe('smallWidth', () => {
  it.each([
    { width: 1600, height: 1067, small: 800 },
    { width: 1200, height: 1600, small: 600 },
    { width: 1000, height: 500, small: 800 },
    { width: 640, height: 480, small: 640 },
  ])('is $small for $width × $height', ({ width, height, small }) => {
    expect(smallWidth({ width, height })).toBe(small)
  })
})

describe('sizesFor', () => {
  it('is the column on a wide screen and the screen less its padding on a phone', () => {
    expect(sizesFor({ count: 1 })).toBe('(min-width: 768px) 736px, calc(100vw - 2rem)')
    expect(sizesFor({ count: 3 })).toBe('(min-width: 768px) 237px, calc((100vw - 3.5rem) / 3)')
  })
})
