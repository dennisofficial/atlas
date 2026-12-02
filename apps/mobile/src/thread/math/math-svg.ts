import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/configmacros/ConfigMacrosConfiguration.js'
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { SVG } from '@mathjax/src/js/output/svg.js'

export const EX_PER_EM = 0.442

const TEX_PACKAGES = ['base', 'ams', 'newcommand', 'configmacros']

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
const document = mathjax.document('', {
  InputJax: new TeX({ packages: TEX_PACKAGES }),
  OutputJax: new SVG({ fontCache: 'none' }),
})

const parseOf = ({ source, display }: { source: string; display: boolean }): IMdMathSvg | null => {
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
  if (cached !== undefined || cache.has(key)) return cached ?? null
  const parsed = parseOf({ source, display })
  cache.set(key, parsed)
  return parsed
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
