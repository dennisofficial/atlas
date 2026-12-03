import { describe, expect, test } from 'bun:test'

import { assembledBundleOf, EProbe, reportOf } from '../bundle'

const BUNDLE = [
  'var __DEV__=false;',
  '__d(function(g,r,i,a,m,e,d){"use strict";r(d[0])},0,[1]);',
  '__d(function(g,r,i,a,m,e,d){var t=Object.defineProperties({},{"./(app)/index.tsx":{enumerable:!0,get:()=>r(d[0])}});function n(e){return t[e]}n.keys=()=>Object.keys(t),m.exports=n},621,[7]);',
  '__d(function(g,r,i,a,m,e,d){"use strict";Object.defineProperty(e,"mathSvgOf",{enumerable:!0,get:function(){return o}});var o=1},3412,[]);',
  '__r(4);',
  '__r(257);',
  '__r(0);',
  '',
].join('\n')

describe('assembledBundleOf', () => {
  const assembled = assembledBundleOf({ bundle: BUNDLE, prelude: 'PRELUDE', epilogue: 'EPILOGUE' })

  test('takes the start modules off the end so the check can run them itself', () => {
    expect(assembled.includes('__r(4);')).toBe(false)
    expect(assembled.includes('"startIds":[4,257,0]')).toBe(true)
  })

  test('finds the route context and the math module', () => {
    expect(assembled.includes('"contextId":621')).toBe(true)
    expect(assembled.includes('"mathId":3412')).toBe(true)
  })

  test('runs the prelude first and the epilogue last', () => {
    expect(assembled.startsWith('PRELUDE\n')).toBe(true)
    expect(assembled.endsWith('\nEPILOGUE\n')).toBe(true)
  })

  test('refuses a bundle with no route context', () => {
    expect(() => assembledBundleOf({ bundle: '__r(0);\n', prelude: '', epilogue: '' })).toThrow(
      'route context',
    )
  })

  test('refuses a bundle with no math module', () => {
    const withoutMath = BUNDLE.replace('"mathSvgOf"', '"other"')
    expect(() => assembledBundleOf({ bundle: withoutMath, prelude: '', epilogue: '' })).toThrow(
      'mathSvgOf',
    )
  })
})

describe('reportOf', () => {
  test('passes when every route loads and the formula draws', () => {
    const output = [
      `${EProbe.RouteOk} ./(app)/index.tsx`,
      `${EProbe.RouteOk} ./_layout.tsx`,
      `${EProbe.FormulaOk} \\frac{a}{b}`,
      `${EProbe.Done} 2`,
    ].join('\n')
    expect(reportOf({ output, exitCode: 0 })).toEqual({ routes: 2, failures: [] })
  })

  test('names a route that failed to load', () => {
    const output = [
      `${EProbe.RouteOk} ./_layout.tsx`,
      `${EProbe.RouteFail} ./(app)/(tabs)/sessions/[id].tsx: TypeError: x`,
      `${EProbe.FormulaOk} x`,
      `${EProbe.Done} 2`,
    ].join('\n')
    expect(reportOf({ output, exitCode: 0 }).failures).toEqual([
      `${EProbe.RouteFail} ./(app)/(tabs)/sessions/[id].tsx: TypeError: x`,
    ])
  })

  test('fails a run that never finished', () => {
    expect(reportOf({ output: `${EProbe.RouteOk} ./a.tsx`, exitCode: 0 }).failures).toEqual([
      'the check never finished',
    ])
  })

  test('fails a run where no formula drew', () => {
    expect(
      reportOf({ output: `${EProbe.RouteOk} ./a.tsx\n${EProbe.Done} 1`, exitCode: 0 }).failures,
    ).toEqual(['no formula rendered'])
  })

  test('fails a bundle where no route loaded', () => {
    expect(
      reportOf({ output: `${EProbe.FormulaOk} x\n${EProbe.Done} 0`, exitCode: 0 }).failures,
    ).toEqual(['no route loaded'])
  })

  const healthy = [`${EProbe.RouteOk} ./a.tsx`, `${EProbe.FormulaOk} x`, `${EProbe.Done} 1`]

  test('fails on an error reported as fatal, even when every probe passed', () => {
    const output = [`${EProbe.Fatal} start 4: TypeError: x`, ...healthy].join('\n')
    expect(reportOf({ output, exitCode: 0 }).failures).toEqual([
      `${EProbe.Fatal} start 4: TypeError: x`,
    ])
  })

  test('fails when the VM exits with an error after the probes passed', () => {
    const output = [...healthy, 'Uncaught Error: late'].join('\n')
    expect(reportOf({ output, exitCode: 1 }).failures).toEqual(['the Hermes VM exited with 1'])
  })
})
