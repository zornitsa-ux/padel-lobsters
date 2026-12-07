// Client-side image processing, shared by avatars (processAvatar), the site
// photos and the blog editor. Every output is redrawn on a canvas, which drops
// the source file's metadata (EXIF, GPS) and its format (HEIC, PNG, JPEG).

export type DecodedImage = ImageBitmap | HTMLImageElement

export interface Size {
  width: number
  height: number
}

export interface Region extends Size {
  x: number
  y: number
}

export interface WebpImage extends Size {
  blob: Blob
}

const WEBP = 'image/webp'
// Tried in order until the file fits `maxBytes`.
const QUALITIES = [0.82, 0.7, 0.55]

/** Scales down to fit `longestSide`, keeping the shape. Never scales up. */
export function fitWithin({
  width,
  height,
  longestSide,
}: Size & {
  longestSide: number
}): Size {
  const scale = Math.min(1, longestSide / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** The largest centred square of the image. */
export function centreSquare({ width, height }: Size): Region {
  const side = Math.min(width, height)
  return { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side }
}

// `createImageBitmap` handles HEIC on iOS Safari. Browsers that reject the
// format there (HEIC on Chrome) get a second try through an <img>.
export async function decodeImage({ file }: { file: File }): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // fall through to <img>
    }
  }
  return await loadViaImg(file)
}

export function releaseImage({ image }: { image: DecodedImage }): void {
  if ('close' in image && typeof image.close === 'function') image.close()
}

function loadViaImg(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("Couldn't read this image — please try a JPEG or PNG."))
    }
    img.src = url
  })
}

export function drawToCanvas({
  image,
  from,
  to,
}: {
  image: DecodedImage
  /** The part of the source to draw. Default: all of it. */
  from?: Region
  to: Size
}): HTMLCanvasElement {
  const source = from ?? { x: 0, y: 0, width: image.width, height: image.height }
  const canvas = document.createElement('canvas')
  canvas.width = to.width
  canvas.height = to.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not get canvas context')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, to.width, to.height)
  return canvas
}

export function canvasToBlob({
  canvas,
  type,
  quality,
}: {
  canvas: HTMLCanvasElement
  type: string
  quality: number
}): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))),
      type,
      quality,
    )
  })
}

async function encodeWebp({
  canvas,
  maxBytes,
}: {
  canvas: HTMLCanvasElement
  maxBytes: number
}): Promise<Blob> {
  for (const quality of QUALITIES) {
    const blob = await canvasToBlob({ canvas, type: WEBP, quality })
    // A browser that can't encode WebP hands back a PNG instead of failing.
    if (blob.type !== WEBP) {
      throw new Error("This browser can't save photos as WebP. Try Chrome, or a newer Safari.")
    }
    if (blob.size <= maxBytes) return blob
  }
  throw new Error('This photo is too large, even after resizing. Try another one.')
}

/**
 * One WebP per entry in `longestSides`, in that order, each scaled down to fit
 * (never up) and at most `maxBytes`. Throws where the browser can't encode
 * WebP: the `site-images` bucket takes nothing else.
 */
export async function resizeToWebp({
  file,
  longestSides,
  maxBytes,
}: {
  file: File
  longestSides: number[]
  maxBytes: number
}): Promise<WebpImage[]> {
  const image = await decodeImage({ file })
  try {
    const images: WebpImage[] = []
    for (const longestSide of longestSides) {
      const to = fitWithin({ width: image.width, height: image.height, longestSide })
      const blob = await encodeWebp({ canvas: drawToCanvas({ image, to }), maxBytes })
      images.push({ blob, ...to })
    }
    return images
  } finally {
    releaseImage({ image })
  }
}
