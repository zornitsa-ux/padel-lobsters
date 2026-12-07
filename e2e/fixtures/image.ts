import { crc32, deflateSync } from 'node:zlib'

function chunk({ type, data }: { type: string; data: Buffer }): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const checksum = Buffer.alloc(4)
  checksum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, checksum])
}

const TYPE = { ascii: 2, long: 4, rational: 5 }

function ifdEntry({
  tag,
  type,
  count,
  value,
}: {
  tag: number
  type: number
  count: number
  /** The value itself when it fits in 4 bytes, else its offset in the block. */
  value: number | string
}): Buffer {
  const entry = Buffer.alloc(12)
  entry.writeUInt16LE(tag, 0)
  entry.writeUInt16LE(type, 2)
  entry.writeUInt32LE(count, 4)
  if (typeof value === 'string') entry.write(value, 8, 'ascii')
  else entry.writeUInt32LE(value, 8)
  return entry
}

const ifd = (entries: Buffer[]) => {
  const count = Buffer.alloc(2)
  count.writeUInt16LE(entries.length)
  return Buffer.concat([count, ...entries, Buffer.alloc(4)])
}

const degrees = ([d, m, s]: [number, number, number]) => {
  const out = Buffer.alloc(24)
  ;[d, m, s].forEach((part, i) => {
    out.writeUInt32LE(part, i * 8)
    out.writeUInt32LE(1, i * 8 + 4)
  })
  return out
}

/**
 * An EXIF block (TIFF, little-endian) with a description and a GPS position
 * in the North Sea. `marker` is the description: look for it in an output
 * file to tell whether the metadata came through.
 */
export function exifWithGps({ marker }: { marker: string }): Buffer {
  const description = Buffer.from(`${marker}\0`, 'ascii')
  const ifd0At = 8
  const gpsAt = ifd0At + 2 + 2 * 12 + 4
  const latitudeAt = gpsAt + 2 + 4 * 12 + 4
  const longitudeAt = latitudeAt + 24
  const descriptionAt = longitudeAt + 24

  const header = Buffer.from([0x49, 0x49, 0x2a, 0x00, ifd0At, 0, 0, 0])
  const ifd0 = ifd([
    ifdEntry({ tag: 0x010e, type: TYPE.ascii, count: description.length, value: descriptionAt }),
    ifdEntry({ tag: 0x8825, type: TYPE.long, count: 1, value: gpsAt }),
  ])
  const gps = ifd([
    ifdEntry({ tag: 1, type: TYPE.ascii, count: 2, value: 'N\0' }),
    ifdEntry({ tag: 2, type: TYPE.rational, count: 3, value: latitudeAt }),
    ifdEntry({ tag: 3, type: TYPE.ascii, count: 2, value: 'E\0' }),
    ifdEntry({ tag: 4, type: TYPE.rational, count: 3, value: longitudeAt }),
  ])
  return Buffer.concat([header, ifd0, gps, degrees([56, 0, 0]), degrees([3, 0, 0]), description])
}

/** A generated PNG (a colour gradient), so no real photo is ever kept in the repo. */
export function gradientPng({
  width,
  height,
  exif,
}: {
  width: number
  height: number
  /** Stored as the PNG's `eXIf` chunk. */
  exif?: Buffer
}): Buffer {
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) {
    row.set([Math.floor((x / width) * 255), 120, 200], 1 + x * 3)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk({ type: 'IHDR', data: header }),
    ...(exif ? [chunk({ type: 'eXIf', data: exif })] : []),
    chunk({ type: 'IDAT', data: deflateSync(Buffer.concat(Array(height).fill(row))) }),
    chunk({ type: 'IEND', data: Buffer.alloc(0) }),
  ])
}
