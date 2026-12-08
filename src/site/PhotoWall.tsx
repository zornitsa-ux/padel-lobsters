import { renderToStaticMarkup } from 'react-dom/server'
import { SITE_PHOTO_SIDES, SITE_PHOTO_SLOTS } from '../features/site-photos/sitePhotoSlots.js'
import type { SitePhoto, SitePhotos } from '../features/site-photos/sitePhotos.js'
import { PHOTO_ATTR } from './headScripts.js'

type UrlFor = (args: { path: string }) => string

// The site's column: `max-w-3xl` with `px-4` (SiteLayout).
const COLUMN_PX = 736
const PADDING_REM = 2
const GAP_REM = 0.75
const GAP_PX = 12

/** The small file's width: the longest side cut to 800, same shape (CONTRACTS C-6). */
export function smallWidth({ width, height }: Pick<SitePhoto, 'width' | 'height'>): number {
  const longest = Math.max(width, height)
  return Math.round((width * Math.min(SITE_PHOTO_SIDES.small, longest)) / longest)
}

/** How wide an image is drawn when `count` of them share a row. */
export function sizesFor({ count }: { count: number }): string {
  const gaps = count - 1
  const wide = Math.round((COLUMN_PX - gaps * GAP_PX) / count)
  const narrow = `100vw - ${PADDING_REM + gaps * GAP_REM}rem`
  return `(min-width: 768px) ${wide}px, calc(${count === 1 ? narrow : `(${narrow}) / ${count}`})`
}

function srcSetFor({ photo, urlFor }: { photo: SitePhoto; urlFor: UrlFor }): string | undefined {
  const small = smallWidth(photo)
  if (small >= photo.width) return undefined
  return `${urlFor({ path: photo.small })} ${small}w, ${urlFor({ path: photo.large })} ${photo.width}w`
}

function WallImage({
  photo,
  urlFor,
  count,
  className,
}: {
  photo: SitePhoto
  urlFor: UrlFor
  count: number
  className: string
}) {
  const srcSet = srcSetFor({ photo, urlFor })
  return (
    <img
      {...{ [PHOTO_ATTR]: '' }}
      src={urlFor({ path: photo.small })}
      srcSet={srcSet}
      sizes={srcSet && sizesFor({ count })}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      loading="lazy"
      decoding="async"
      className={className}
    />
  )
}

// An upright lead would fill the screen at its own shape, so it is cropped.
const LEAD = 'h-auto w-full rounded-2xl'
const LEAD_UPRIGHT = 'aspect-[4/3] w-full rounded-2xl object-cover'

/** The lead photo (full width) and the row under it. A photo on its own leads. */
export function arrangeWall({ photos }: { photos: SitePhotos }): {
  lead?: SitePhoto
  row: SitePhoto[]
} {
  const filled = SITE_PHOTO_SLOTS.flatMap(({ id }) => {
    const photo = photos[id]
    return photo ? [photo] : []
  })
  const lead = photos.group ?? (filled.length === 1 ? filled[0] : undefined)
  return { lead, row: filled.filter((photo) => photo !== lead) }
}

/** Home's photos (DESIGN § Look). Props only: it is rendered on the server. */
export function PhotoWall({ photos, urlFor }: { photos: SitePhotos; urlFor: UrlFor }) {
  const { lead, row } = arrangeWall({ photos })
  if (!lead && !row.length) return null
  return (
    <div className="space-y-3">
      {lead && (
        <WallImage
          photo={lead}
          urlFor={urlFor}
          count={1}
          className={lead.height > lead.width ? LEAD_UPRIGHT : LEAD}
        />
      )}
      {row.length > 0 && (
        <div className="flex gap-3">
          {row.map((photo) => (
            <WallImage
              key={photo.small}
              photo={photo}
              urlFor={urlFor}
              count={row.length}
              className="aspect-[4/3] min-w-0 flex-1 rounded-2xl object-cover only:aspect-[2/1]"
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** The block Home loads under its intro: the filled slots, or nothing. */
export const renderPhotoWall = ({
  photos,
  urlFor,
}: {
  photos: SitePhotos
  urlFor: UrlFor
}): string => renderToStaticMarkup(<PhotoWall photos={photos} urlFor={urlFor} />)
