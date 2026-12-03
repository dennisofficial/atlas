import { describe, expect, test } from 'bun:test'
import path from 'node:path'

import * as mathJaxContext from '@mathjax/src/js/util/context.js'

import * as shim from '../src/thread/math/mathjax-context'

const { MATHJAX_CONTEXT_SHIM, resolveMathJax } = require('../mathjax-resolver.js') as {
  MATHJAX_CONTEXT_SHIM: string
  resolveMathJax: (
    context: { resolveRequest: (context: unknown, name: string, platform: string) => unknown },
    moduleName: string,
    platform: string,
  ) => unknown
}

const contextOf = (filePath: string) => {
  const requested: string[] = []
  return {
    requested,
    context: {
      resolveRequest: (_context: unknown, name: string) => {
        requested.push(name)
        return { type: 'sourceFile', filePath }
      },
    },
  }
}

describe('resolveMathJax', () => {
  test('maps a MathJax package import to its file', () => {
    const { context, requested } = contextOf('/x/a.js')
    resolveMathJax(context, '#default-font/svg/default.js', 'ios')
    expect(requested).toEqual(['@mathjax/mathjax-newcm-font/mjs/svg/default.js'])
  })

  test('swaps the MathJax browser probe for the shim', () => {
    for (const flavour of ['mjs', 'cjs']) {
      const file = `/repo/node_modules/@mathjax/src/${flavour}/util/context.js`
      expect(resolveMathJax(contextOf(file).context, '../util/context.js', 'ios')).toEqual({
        type: 'sourceFile',
        filePath: MATHJAX_CONTEXT_SHIM,
      })
    }
  })

  test('leaves every other module alone', () => {
    const resolved = { type: 'sourceFile', filePath: '/repo/src/util/context.js' }
    expect(resolveMathJax(contextOf(resolved.filePath).context, './context', 'ios')).toEqual(
      resolved,
    )
  })

  test('points at the shim module', () => {
    expect(MATHJAX_CONTEXT_SHIM).toBe(
      path.join(import.meta.dir, '..', 'src', 'thread', 'math', 'mathjax-context.ts'),
    )
  })
})

describe('mathjax context shim', () => {
  test('exports what MathJax exports', () => {
    expect(Object.keys(shim).sort()).toEqual(Object.keys(mathJaxContext).sort())
    expect(Object.keys(shim.context).sort()).toEqual(Object.keys(mathJaxContext.context).sort())
  })

  test('reports no browser, so nothing reads navigator', () => {
    expect(shim.hasWindow).toBe(false)
    expect(shim.context.window).toBeNull()
    expect(shim.context.document).toBeNull()
    expect(shim.context.path('a/b.js')).toBe('a/b.js')
  })
})
