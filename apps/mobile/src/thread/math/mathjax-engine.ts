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

const TEX_PACKAGES = ['base', 'ams', 'newcommand', 'configmacros']

const NEW_DEFINITION_TABLES = ['new-Command', 'new-Environment', 'new-Delimiter']

const PRELOADED_RANGES = ['calligraphic', 'double-struck', 'fraktur', 'script', 'variants']

export interface IMathEngine {
  htmlOf: (args: { source: string; display: boolean }) => string
}

interface IDynamicRange {
  setup: (font: unknown) => void
}

interface IMacroTable {
  map: Map<string, unknown>
}

const dynamicRangesOf = (font: object): Record<string, IDynamicRange> | null => {
  const owner = font.constructor as unknown as { dynamicFiles?: Record<string, IDynamicRange> }
  return owner.dynamicFiles ?? null
}

const isMacroTable = (value: unknown): value is IMacroTable =>
  value instanceof Object && 'map' in value && (value as IMacroTable).map instanceof Map

export const createMathEngine = (): IMathEngine => {
  const adaptor = liteAdaptor()
  RegisterHTMLHandler(adaptor)
  const tex = new TeX({ packages: TEX_PACKAGES })
  const output = new SVG({ fontCache: 'none' })
  const document = mathjax.document('', { InputJax: tex, OutputJax: output })
  const font = output.font
  const ranges = dynamicRangesOf(font)
  for (const name of PRELOADED_RANGES) ranges?.[name]?.setup(font)

  const forgetMacros = () => {
    for (const name of NEW_DEFINITION_TABLES) {
      const table = tex.parseOptions.handlers.retrieve(name)
      if (isMacroTable(table)) table.map.clear()
    }
  }

  return {
    htmlOf: ({ source, display }) => {
      try {
        const node = document.convert(display ? source : `\\textstyle ${source}`, { display: true })
        return adaptor.outerHTML(node)
      } finally {
        forgetMacros()
      }
    },
  }
}
