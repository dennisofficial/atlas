import { Resvg } from '@resvg/resvg-js'

const RASTER_EDGE_PX = 128

const HREF_ATTRIBUTE = /\s(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi

const SCRIPT_ELEMENT = /<script\b[\s\S]*?(?:<\/script\s*>|$)/gi

const isInternalReference = (value: string): boolean => {
  const trimmed = value.trim().toLowerCase()
  return trimmed.startsWith('#') || trimmed.startsWith('data:image/')
}

export const withoutExternalReferences = (svg: string): string =>
  svg
    .replace(SCRIPT_ELEMENT, '')
    .replace(HREF_ATTRIBUTE, (attribute, double: string | undefined, single: string | undefined) =>
      isInternalReference(double ?? single ?? '') ? attribute : '',
    )

export const rasteriseSvg = (svg: string): Uint8Array | undefined => {
  try {
    const probe = new Resvg(withoutExternalReferences(svg), {
      font: { loadSystemFonts: false },
    })
    if (probe.width <= 0 || probe.height <= 0) return undefined
    const wide = probe.width >= probe.height
    const sized = new Resvg(withoutExternalReferences(svg), {
      font: { loadSystemFonts: false },
      fitTo: { mode: wide ? 'width' : 'height', value: RASTER_EDGE_PX },
    })
    return new Uint8Array(sized.render().asPng())
  } catch {
    return undefined
  }
}
