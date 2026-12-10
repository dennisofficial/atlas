import type { ImageSize } from './limits'
import type { PngCodec } from './png-bytes'
import { decodePng } from './png-decode'
import { encodePng } from './png-encode'
import { downscaleRgba } from './rgba-downscale'

export type { PngCodec, RgbaImage } from './png-bytes'
export { decodePng } from './png-decode'
export { encodePng } from './png-encode'
export { downscaleRgba } from './rgba-downscale'

export function downscalePng(args: {
  bytes: Uint8Array
  target: ImageSize
  codec: PngCodec
}): Uint8Array | null {
  const decoded = decodePng(args.bytes, args.codec)
  if (decoded === null) return null
  if (args.target.width >= decoded.size.width && args.target.height >= decoded.size.height)
    return null

  const encoded = encodePng(downscaleRgba(decoded, args.target), args.codec)
  return encoded.byteLength < args.bytes.byteLength ? encoded : null
}
