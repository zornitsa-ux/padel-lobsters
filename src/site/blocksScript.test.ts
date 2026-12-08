// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blocksScript, NEXT_EVENT_URL, PHOTO_WALL_URL } from './headScripts'

const WALL =
  '<div><img data-photo="" src="/lead.webp"><div>' +
  '<img data-photo="" src="/a.webp"><img data-photo="" src="/b.webp"></div></div>'

async function loadHome({ blocks }: { blocks: Record<string, string | 'fails'> }) {
  document.body.innerHTML =
    `<div data-block="${PHOTO_WALL_URL}" hidden></div>` +
    `<div data-block="${NEXT_EVENT_URL}" hidden></div>`
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = blocks[url]
      if (body === 'fails') throw new Error('offline')
      return { ok: body !== undefined, text: async () => body ?? 'Not found' }
    }),
  )
  new Function(blocksScript())()
  await new Promise((r) => setTimeout(r, 0))
  const [wall, nextEvent] = [...document.querySelectorAll<HTMLElement>('[data-block]')]
  return { wall, nextEvent }
}

const failToLoad = ({ src }: { src: string }) =>
  document.querySelector(`img[src="${src}"]`)?.dispatchEvent(new Event('error'))

afterEach(() => vi.unstubAllGlobals())

describe('blocksScript', () => {
  it('fills and shows each block from its own address', async () => {
    const { wall, nextEvent } = await loadHome({
      blocks: { [PHOTO_WALL_URL]: WALL, [NEXT_EVENT_URL]: '<section>Next</section>' },
    })
    expect(wall.hidden).toBe(false)
    expect(wall.querySelectorAll('img')).toHaveLength(3)
    expect(nextEvent.innerHTML).toBe('<section>Next</section>')
  })

  it.each([
    { name: 'an empty answer', body: '' },
    { name: 'a failed fetch', body: 'fails' as const },
    { name: 'an error answer', body: undefined },
  ])('leaves a block hidden and empty after $name, and still fills the other', async ({ body }) => {
    const { wall, nextEvent } = await loadHome({
      blocks: {
        ...(body === undefined ? {} : { [PHOTO_WALL_URL]: body }),
        [NEXT_EVENT_URL]: '<p>x</p>',
      },
    })
    expect(wall.hidden).toBe(true)
    expect(wall.innerHTML).toBe('')
    expect(nextEvent.hidden).toBe(false)
  })

  it('takes out a photo that fails to load and keeps the rest', async () => {
    const { wall } = await loadHome({ blocks: { [PHOTO_WALL_URL]: WALL } })
    failToLoad({ src: '/a.webp' })
    expect([...wall.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([
      '/lead.webp',
      '/b.webp',
    ])
    expect(wall.hidden).toBe(false)
  })

  it('fills the blocks from the top down, whichever answers first', async () => {
    document.body.innerHTML = `<div data-block="${PHOTO_WALL_URL}" hidden></div><div data-block="${NEXT_EVENT_URL}" hidden></div>`
    let answerWall: (html: string) => void = () => {}
    const slowWall = new Promise<string>((resolve) => (answerWall = resolve))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => ({
        ok: true,
        text: () => (url === PHOTO_WALL_URL ? slowWall : Promise.resolve('<p>x</p>')),
      })),
    )
    new Function(blocksScript())()
    await new Promise((r) => setTimeout(r, 0))
    const [wall, nextEvent] = [...document.querySelectorAll<HTMLElement>('[data-block]')]
    expect(nextEvent.hidden).toBe(true)
    answerWall(WALL)
    await new Promise((r) => setTimeout(r, 0))
    expect(wall.hidden).toBe(false)
    expect(nextEvent.hidden).toBe(false)
  })

  it('drops the sizes of the photos left beside one that failed', async () => {
    const { wall } = await loadHome({
      blocks: { [PHOTO_WALL_URL]: WALL.replaceAll('data-photo=""', 'data-photo="" sizes="10px"') },
    })
    failToLoad({ src: '/a.webp' })
    const sizes = (src: string) => wall.querySelector(`img[src="${src}"]`)?.getAttribute('sizes')
    expect(sizes('/b.webp')).toBeNull()
    expect(sizes('/lead.webp')).toBe('10px')
  })

  it('takes out the row with its last photo', async () => {
    const { wall } = await loadHome({ blocks: { [PHOTO_WALL_URL]: WALL } })
    failToLoad({ src: '/a.webp' })
    failToLoad({ src: '/b.webp' })
    expect(wall.innerHTML).toBe('<div><img data-photo="" src="/lead.webp"></div>')
  })

  it('hides the wall once no photo is left', async () => {
    const { wall } = await loadHome({ blocks: { [PHOTO_WALL_URL]: WALL } })
    for (const src of ['/lead.webp', '/a.webp', '/b.webp']) failToLoad({ src })
    expect(wall.hidden).toBe(true)
    expect(wall.innerHTML).toBe('')
  })

  it('leaves other images alone', async () => {
    const { nextEvent } = await loadHome({
      blocks: { [NEXT_EVENT_URL]: '<section><img src="/logo.webp"></section>' },
    })
    failToLoad({ src: '/logo.webp' })
    expect(nextEvent.querySelector('img')).not.toBeNull()
    expect(nextEvent.hidden).toBe(false)
  })
})
