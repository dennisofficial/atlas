import { loadWithoutFatalReport } from './load-without-fatal-report'
import type { IMathEngine } from './mathjax-engine'

export const EX_PER_EM = 0.442

export const MATH_CACHE_LIMIT = 300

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

type MathSvgOf = (args: { source: string; display: boolean }) => IMdMathSvg | null

const SVG_TAG = /<svg[^>]*>/
const VIEW_BOX = /viewBox="([^"]+)"/
const WIDTH_EX = /width="([\d.]+)ex"/
const HEIGHT_EX = /height="([\d.]+)ex"/
const BROKEN = /data-mml-node="merror"|data-mjx-error=/
const DATA_ATTRIBUTES = / data-[\w-]+="[^"]*"/g

const svgOfHtml = (html: string): IMdMathSvg | null => {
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
    inner: html.slice(tag.index + tag[0].length, close).replace(DATA_ATTRIBUTES, ''),
  }
}

const startedEngineOf = (loadEngine: () => IMathEngine): (() => IMathEngine | null) => {
  let engine: IMathEngine | null | undefined
  return () => {
    if (engine !== undefined) return engine
    try {
      engine = loadEngine()
    } catch {
      engine = null
    }
    return engine
  }
}

export const createMathSvg = ({
  loadEngine,
}: {
  loadEngine: () => IMathEngine
}): { mathSvgOf: MathSvgOf } => {
  const engineOf = startedEngineOf(loadEngine)
  const cache = new Map<string, IMdMathSvg | null>()

  const parseOf: MathSvgOf = ({ source, display }) => {
    const engine = engineOf()
    if (engine === null) return null
    try {
      return svgOfHtml(engine.htmlOf({ source, display }))
    } catch {
      return null
    }
  }

  const mathSvgOf: MathSvgOf = ({ source, display }) => {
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

  return { mathSvgOf }
}

const loadMathJax = (): IMathEngine => {
  const engine: typeof import('./mathjax-engine') | undefined = loadWithoutFatalReport(() =>
    require('./mathjax-engine'),
  )
  if (engine === undefined) throw new Error('MathJax did not load')
  return engine.createMathEngine()
}

export const { mathSvgOf } = createMathSvg({ loadEngine: loadMathJax })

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
