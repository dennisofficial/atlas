import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/configmacros/ConfigMacrosConfiguration.js'
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/calligraphic.js'
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/double-struck.js'
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/fraktur.js'
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/script.js'
import '@mathjax/mathjax-newcm-font/js/svg/dynamic/variants.js'

export const EX_PER_EM = 0.442

export const MATH_CACHE_LIMIT = 300

const TEX_PACKAGES = ['base', 'ams', 'newcommand', 'configmacros']

const NEW_COMMAND_TABLE = 'new-Command'

export interface IMdMathSvg {
  viewBox: string
  widthEx: number
  heightEx: number
  inner: string
}

export interface IMdMathSize {
  width: number
  height: number
}

const SVG_TAG = /<svg[^>]*>/
const VIEW_BOX = /viewBox="([^"]+)"/
const WIDTH_EX = /width="([\d.]+)ex"/
const HEIGHT_EX = /height="([\d.]+)ex"/
const BROKEN = /data-mml-node="merror"|data-mjx-error=/
const cache = new Map<string, IMdMathSvg | null>()

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const tex = new TeX({ packages: TEX_PACKAGES })
const output = new SVG({ fontCache: 'none' })
const document = mathjax.document('', { InputJax: tex, OutputJax: output })

// MathJax fetches a font range on first use and a synchronous convert cannot wait for it. The imports
// above replace those loads with local data, so applying them here keeps common math synchronous. A
// range left out still asks to load, which parseOf turns into the source fallback.
const PRELOADED_RANGES = ['calligraphic', 'double-struck', 'fraktur', 'script', 'variants']

interface IDynamicRange {
  setup: (font: unknown) => void
}

const dynamicRangesOf = (font: object): Record<string, IDynamicRange> | null => {
  const owner = font.constructor as unknown as { dynamicFiles?: Record<string, IDynamicRange> }
  return owner.dynamicFiles ?? null
}

const font = output.font
const ranges = dynamicRangesOf(font)
for (const name of PRELOADED_RANGES) ranges?.[name]?.setup(font)

interface IMacroTable {
  map: Map<string, unknown>
}

const isMacroTable = (value: unknown): value is IMacroTable =>
  value instanceof Object && 'map' in value && (value as IMacroTable).map instanceof Map

const forgetMacros = () => {
  const table = tex.parseOptions.handlers.retrieve(NEW_COMMAND_TABLE)
  if (isMacroTable(table)) table.map.clear()
}

const parseOf = ({ source, display }: { source: string; display: boolean }): IMdMathSvg | null => {
  try {
    // MathJax 4 measures text-mode math from its first token only; display mode measures it whole.
    const node = document.convert(display ? source : `\\textstyle ${source}`, { display: true })
    const html = adaptor.outerHTML(node)
    if (BROKEN.test(html)) return null
    const tag = SVG_TAG.exec(html)
    const viewBox = VIEW_BOX.exec(tag?.[0] ?? '')
    const width = WIDTH_EX.exec(tag?.[0] ?? '')
    const height = HEIGHT_EX.exec(tag?.[0] ?? '')
    const close = html.lastIndexOf('</svg>')
    if (tag === null || viewBox === null || width === null || height === null || close < 0)
      return null
    return {
      viewBox: viewBox[1] ?? '',
      widthEx: Number(width[1]),
      heightEx: Number(height[1]),
      inner: html.slice(tag.index + tag[0].length, close),
    }
  } catch {
    // A font range that is not preloaded asks for an asynchronous load; the caller draws the source.
    return null
  } finally {
    forgetMacros()
  }
}

export const mathSvgOf = ({
  source,
  display,
}: {
  source: string
  display: boolean
}): IMdMathSvg | null => {
  const key = `${display ? 'block' : 'inline'}:${source}`
  const cached = cache.get(key)
  if (cached !== undefined) {
    cache.delete(key)
    cache.set(key, cached)
    return cached
  }
  const math = parseOf({ source, display })
  cache.set(key, math)
  if (cache.size > MATH_CACHE_LIMIT) {
    const oldest = cache.keys().next()
    if (oldest.done !== true) cache.delete(oldest.value)
  }
  return math
}

export const mathSizeOf = ({
  widthEx,
  heightEx,
  fontSize,
}: {
  widthEx: number
  heightEx: number
  fontSize: number
}): IMdMathSize => ({
  width: Math.ceil(widthEx * fontSize * EX_PER_EM),
  height: Math.ceil(heightEx * fontSize * EX_PER_EM),
})

export const mathXmlOf = ({ math, color }: { math: IMdMathSvg; color: string }): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${math.viewBox}" fill="${color}" stroke="${color}">${math.inner.replaceAll('currentColor', color)}</svg>`
