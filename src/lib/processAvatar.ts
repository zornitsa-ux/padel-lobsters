// Padel Lobsters — client-side avatar processing.
//
// Takes whatever the user picked (any image format the browser can decode,
// including HEIC on Safari) and returns a 256x256 center-cropped WebP blob.
// Drops a typical 4–10 MB phone photo to ~15–30 KB before upload, and gives
// every player file a uniform `.webp` extension so re-uploads can overwrite
// cleanly and the rendered <img> never has to deal with HEIC again.
//
// Usage:
//   const blob = await processAvatar(file)
//   await supabase.storage.from('avatars').upload(`player-${id}.webp`, blob, {
//     upsert: true, contentType: 'image/webp',
//   })

import { canvasToBlob, centreSquare, decodeImage, drawToCanvas, releaseImage } from './processImage'

const SIZE = 256
const QUALITY = 0.85

export async function processAvatar(file: File): Promise<Blob> {
  if (!file) throw new Error('No file provided')

  const image = await decodeImage({ file })
  // Square crop before scaling, so portrait/landscape photos don't get stretched.
  const canvas = drawToCanvas({
    image,
    from: centreSquare({ width: image.width, height: image.height }),
    to: { width: SIZE, height: SIZE },
  })
  releaseImage({ image })

  // Try WebP first; fall back to JPEG on the rare browser that can't encode
  // WebP (very old Safari mostly). The extension is still .webp on Supabase
  // — if the browser produced a JPEG blob the contentType in the upload call
  // tells Supabase to serve it correctly regardless of extension.
  try {
    return await canvasToBlob({ canvas, type: 'image/webp', quality: QUALITY })
  } catch {
    return await canvasToBlob({ canvas, type: 'image/jpeg', quality: QUALITY })
  }
}
