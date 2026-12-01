import { Resvg } from '@resvg/resvg-js'
import type { RasterImage } from '@dltech/atlas-plugin-mcp/core'

import type { EIconMediaType } from './icon-files'

const MEASURE_EDGE_PX = 64

// resvg-js 2.6.2 renders a webp or a broken <image> as nothing, with no error, so a blank render means "not decoded".
const isBlank = (rgba: Uint8Array): boolean => rgba.every((value) => value === 0)

const base64Of = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')

export const pixelsOf = (args: {
  bytes: Uint8Array
  mediaType: EIconMediaType
}): RasterImage | undefined => {
  const edge = MEASURE_EDGE_PX
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${edge}" height="${edge}">` +
    `<image width="${edge}" height="${edge}" preserveAspectRatio="none" href="data:${args.mediaType};base64,${base64Of(args.bytes)}"/></svg>`
  try {
    const rendered = new Resvg(svg, {
      font: { loadSystemFonts: false },
      fitTo: { mode: 'width', value: edge },
    }).render()
    const rgba = new Uint8Array(rendered.pixels)
    if (rendered.width <= 0 || rendered.height <= 0) return undefined
    if (isBlank(rgba)) return undefined
    return { width: rendered.width, height: rendered.height, rgba }
  } catch {
    return undefined
  }
}
