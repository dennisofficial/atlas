import { createHash } from 'node:crypto'
import { decodeBase64, decodesAsImage, imageMediaType, imageSize } from '@dltech/atlas-core'

import { EIconMediaType, iconExtensionOf, MAX_ICON_BYTES } from './icon-files'
import { rasteriseSvg } from './svg-raster'

const MIN_EDGE_PX = 16

const MAX_EDGE_PX = 1024

const SVG_SNIFF_BYTES = 1024

const DATA_URI = /^data:([^,;]*)((?:;[^,;]*)*),([\s\S]*)$/i

export type StoredIcon = {
  bytes: Uint8Array
  mediaType: EIconMediaType
  file: string
}

const isSvgText = (bytes: Uint8Array): boolean => {
  const head = new TextDecoder()
    .decode(bytes.subarray(0, SVG_SNIFF_BYTES))
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase()
  return head.startsWith('<svg') || head.startsWith('<?xml')
}

const storedOf = (args: { bytes: Uint8Array; mediaType: EIconMediaType }): StoredIcon => ({
  ...args,
  file: `${createHash('sha256').update(args.bytes).digest('hex')}.${iconExtensionOf(args.mediaType)}`,
})

const rasterOf = (bytes: Uint8Array): StoredIcon | undefined => {
  const detected = imageMediaType(bytes)
  if (detected === null || detected === 'image/gif') return undefined
  if (!decodesAsImage({ bytes, mediaType: detected })) return undefined
  const size = imageSize({ bytes, mediaType: detected })
  if (size === null) return undefined
  const { width, height } = size
  if (Math.min(width, height) < MIN_EDGE_PX || Math.max(width, height) > MAX_EDGE_PX) {
    return undefined
  }
  return storedOf({ bytes, mediaType: detected as EIconMediaType })
}

export const sanitiseIcon = (bytes: Uint8Array): StoredIcon | undefined => {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_ICON_BYTES) return undefined
  if (isSvgText(bytes)) {
    const png = rasteriseSvg(new TextDecoder().decode(bytes))
    return png === undefined ? undefined : rasterOf(png)
  }
  return rasterOf(bytes)
}

export const bytesOfDataUri = (src: string): Uint8Array | undefined => {
  const match = DATA_URI.exec(src)
  if (match === null) return undefined
  const [, , parameters = '', payload = ''] = match
  const isBase64 = parameters.toLowerCase().split(';').includes('base64')
  if (payload.length > MAX_ICON_BYTES * 2) return undefined
  try {
    const bytes = isBase64
      ? decodeBase64(payload)
      : new TextEncoder().encode(decodeURIComponent(payload))
    return bytes.byteLength > MAX_ICON_BYTES ? undefined : bytes
  } catch {
    return undefined
  }
}
