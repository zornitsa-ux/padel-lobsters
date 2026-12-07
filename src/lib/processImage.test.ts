// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { centreSquare, fitWithin, resizeToWebp } from './processImage'
import { processAvatar } from './processAvatar'

describe('fitWithin', () => {
  it('scales the longest side down and keeps the shape', () => {
    expect(fitWithin({ width: 4000, height: 3000, longestSide: 1600 })).toEqual({
      width: 1600,
      height: 1200,
    })
    expect(fitWithin({ width: 3000, height: 4000, longestSide: 800 })).toEqual({
      width: 600,
      height: 800,
    })
  })

  it('never scales up', () => {
    expect(fitWithin({ width: 640, height: 480, longestSide: 1600 })).toEqual({
      width: 640,
      height: 480,
    })
  })
})

describe('centreSquare', () => {
  it('takes the middle of a landscape photo', () => {
    expect(centreSquare({ width: 400, height: 200 })).toEqual({
      x: 100,
      y: 0,
      width: 200,
      height: 200,
    })
  })
})

// jsdom has no canvas: the decoder, the 2d context and the encoder are stood in for.
describe('with a generated image', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'generated.png', { type: 'image/png' })
  const close = vi.fn()
  const drawImage = vi.fn()
  let encoded: { type: string; size: number }[]
  let qualities: number[]

  const blobOf = ({ type, size }: { type: string; size: number }) =>
    new Blob([new Uint8Array(size)], { type })

  beforeEach(() => {
    encoded = []
    qualities = []
    close.mockClear()
    drawImage.mockClear()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 4000, height: 3000, close })),
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback, type, quality) => {
        qualities.push(quality as number)
        const next = encoded.shift() ?? { type: type ?? 'image/png', size: 10 }
        callback(blobOf(next))
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('makes one WebP per size, scaled to fit, and releases the bitmap', async () => {
    const images = await resizeToWebp({ file, longestSides: [800, 1600], maxBytes: 100 })

    expect(images.map(({ width, height, blob }) => [width, height, blob.type])).toEqual([
      [800, 600, 'image/webp'],
      [1600, 1200, 'image/webp'],
    ])
    expect(drawImage.mock.calls[1].slice(1)).toEqual([0, 0, 4000, 3000, 0, 0, 1600, 1200])
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('lowers the quality until the file fits', async () => {
    encoded = [
      { type: 'image/webp', size: 300 },
      { type: 'image/webp', size: 90 },
    ]

    const [image] = await resizeToWebp({ file, longestSides: [1600], maxBytes: 100 })

    expect(image.blob.size).toBe(90)
    expect(qualities).toHaveLength(2)
    expect(qualities[1]).toBeLessThan(qualities[0])
  })

  it('refuses a photo that stays too large', async () => {
    encoded = [1, 2, 3].map(() => ({ type: 'image/webp', size: 300 }))

    await expect(resizeToWebp({ file, longestSides: [1600], maxBytes: 100 })).rejects.toThrow(
      /too large/,
    )
    expect(close).toHaveBeenCalledTimes(1)
  })

  it("refuses a browser that can't encode WebP", async () => {
    encoded = [{ type: 'image/png', size: 10 }]

    await expect(resizeToWebp({ file, longestSides: [1600], maxBytes: 100 })).rejects.toThrow(
      /WebP/,
    )
  })

  it('still crops an avatar to a centred 256 px square', async () => {
    const blob = await processAvatar(file)

    expect(blob.type).toBe('image/webp')
    expect(drawImage.mock.calls[0].slice(1)).toEqual([500, 0, 3000, 3000, 0, 0, 256, 256])
    expect(close).toHaveBeenCalledTimes(1)
  })
})
