import { afterEach, describe, expect, test } from 'bun:test'

import { loadWithoutFatalReport } from '../load-without-fatal-report'
import { createMathSvg } from '../math-svg'
import type { IMathEngine } from '../mathjax-engine'

type ModuleFactory = (...args: unknown[]) => void

interface IMetroScope {
  ErrorUtils?: { reportFatalError: (error: unknown) => void }
  __r?: (id: number) => { createMathEngine: () => IMathEngine } | undefined
  __d?: (factory: ModuleFactory, id: number, dependencies: number[]) => void
  __c?: unknown
  __registerSegment?: unknown
}

const scope = globalThis as IMetroScope

const metroRequireSource = async () => {
  const reactNative = require.resolve('react-native/package.json')
  const polyfill = require.resolve('metro-runtime/src/polyfills/require.js', {
    paths: [reactNative],
  })
  return Bun.file(polyfill).text()
}

const installMetro = async () => {
  const fatals: unknown[] = []
  scope.ErrorUtils = { reportFatalError: (error) => fatals.push(error) }
  const install = new Function(
    'global',
    '__DEV__',
    '__METRO_GLOBAL_PREFIX__',
    await metroRequireSource(),
  )
  install(globalThis, false, '')
  const failing: ModuleFactory = () => {
    throw new TypeError("Cannot read property 'includes' of undefined")
  }
  scope.__d?.(failing, 1, [])
  scope.__d?.(failing, 2, [])
  return { fatals, requireModule: (id: number) => scope.__r?.(id) }
}

afterEach(() => {
  delete scope.ErrorUtils
  delete scope.__r
  delete scope.__d
  delete scope.__c
  delete scope.__registerSegment
})

describe('loading MathJax through Metro', () => {
  test('a throw at import in a plain Metro require is reported as fatal', async () => {
    const { fatals, requireModule } = await installMetro()
    expect(requireModule(2)).toBeUndefined()
    expect(fatals).toHaveLength(1)
  })

  test('a throw at import falls back and reports nothing fatal', async () => {
    const { fatals, requireModule } = await installMetro()
    const math = createMathSvg({
      loadEngine: () => {
        const engine = loadWithoutFatalReport(() => requireModule(1))
        if (engine === undefined) throw new Error('MathJax did not load')
        return engine.createMathEngine()
      },
    })
    expect(math.mathSvgOf({ source: 'x^2', display: false })).toBeNull()
    expect(fatals).toEqual([])
    expect(scope.ErrorUtils).toBeDefined()
  })

  test('a module that loads is returned as usual', async () => {
    const { fatals } = await installMetro()
    scope.__d?.(
      (...args: unknown[]) => {
        const exports = args[5] as { value?: number }
        exports.value = 7
      },
      3,
      [],
    )
    const loaded = loadWithoutFatalReport(() => scope.__r?.(3) as { value?: number } | undefined)
    expect(loaded?.value).toBe(7)
    expect(fatals).toEqual([])
  })
})
