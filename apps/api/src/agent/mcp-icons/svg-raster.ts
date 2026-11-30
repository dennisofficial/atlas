import { Resvg } from '@resvg/resvg-js'

const RASTER_EDGE_PX = 128

const DECLARATION = /<!\s*(?:doctype|entity)/i

const CHARACTER_REFERENCE = /&#/

const HREF_START = /(?<![\w.-])(?:[\w.-]+:)?href\s*=\s*/gi

const URL_CALL = /url\(\s*(['"]?)(#?)/gi

const hasForeignHref = (svg: string): boolean => {
  for (const match of svg.matchAll(HREF_START)) {
    const rest = svg.slice(match.index + match[0].length)
    const quote = rest[0]
    if (quote !== '"' && quote !== "'") return true
    if (rest[1] !== '#') return true
  }
  return false
}

const hasForeignUrl = (svg: string): boolean => {
  for (const match of svg.matchAll(URL_CALL)) {
    if (match[2] !== '#') return true
  }
  return false
}

const isSafeSvg = (svg: string): boolean =>
  !DECLARATION.test(svg) &&
  !CHARACTER_REFERENCE.test(svg) &&
  !svg.includes('\\') &&
  !hasForeignHref(svg) &&
  !hasForeignUrl(svg)

export const rasteriseSvg = (svg: string): Uint8Array | undefined => {
  if (!isSafeSvg(svg)) return undefined
  try {
    const probe = new Resvg(svg, { font: { loadSystemFonts: false } })
    if (probe.width <= 0 || probe.height <= 0) return undefined
    const wide = probe.width >= probe.height
    const sized = new Resvg(svg, {
      font: { loadSystemFonts: false },
      fitTo: { mode: wide ? 'width' : 'height', value: RASTER_EDGE_PX },
    })
    return new Uint8Array(sized.render().asPng())
  } catch {
    return undefined
  }
}
