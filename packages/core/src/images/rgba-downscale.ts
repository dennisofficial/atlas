import type { ImageSize } from './limits'
import type { RgbaImage } from './png-bytes'

export function downscaleRgba(image: RgbaImage, target: ImageSize): RgbaImage {
  const { width, height } = image.size
  const { width: outWidth, height: outHeight } = target

  if (outWidth >= width && outHeight >= height)
    return { size: image.size, rgba: new Uint8Array(image.rgba) }

  const horizontal = new Uint8Array(outWidth * height * 4)
  const xRatio = width / outWidth

  for (let y = 0; y < height; y += 1) {
    for (let ox = 0; ox < outWidth; ox += 1) {
      const from = ox * xRatio
      const to = (ox + 1) * xRatio
      const first = Math.floor(from)
      const last = Math.min(Math.ceil(to), width)

      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sx = first; sx < last; sx += 1) {
        const cover = Math.min(to, sx + 1) - Math.max(from, sx)
        const at = (y * width + sx) * 4
        r += (image.rgba[at] ?? 0) * cover
        g += (image.rgba[at + 1] ?? 0) * cover
        b += (image.rgba[at + 2] ?? 0) * cover
        a += (image.rgba[at + 3] ?? 0) * cover
      }

      const span = to - from
      const out = (y * outWidth + ox) * 4
      horizontal[out] = Math.round(r / span)
      horizontal[out + 1] = Math.round(g / span)
      horizontal[out + 2] = Math.round(b / span)
      horizontal[out + 3] = Math.round(a / span)
    }
  }

  const scaled = new Uint8Array(outWidth * outHeight * 4)
  const yRatio = height / outHeight

  for (let oy = 0; oy < outHeight; oy += 1) {
    const from = oy * yRatio
    const to = (oy + 1) * yRatio
    const first = Math.floor(from)
    const last = Math.min(Math.ceil(to), height)

    for (let ox = 0; ox < outWidth; ox += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = first; sy < last; sy += 1) {
        const cover = Math.min(to, sy + 1) - Math.max(from, sy)
        const at = (sy * outWidth + ox) * 4
        r += (horizontal[at] ?? 0) * cover
        g += (horizontal[at + 1] ?? 0) * cover
        b += (horizontal[at + 2] ?? 0) * cover
        a += (horizontal[at + 3] ?? 0) * cover
      }

      const span = to - from
      const out = (oy * outWidth + ox) * 4
      scaled[out] = Math.round(r / span)
      scaled[out + 1] = Math.round(g / span)
      scaled[out + 2] = Math.round(b / span)
      scaled[out + 3] = Math.round(a / span)
    }
  }

  return { size: { width: outWidth, height: outHeight }, rgba: scaled }
}
