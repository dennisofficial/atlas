import { afterEach, expect, test } from 'bun:test'
import path from 'node:path'

import { EProbe, reportOf } from '../bundle'

type Handler = (error: unknown, isFatal: boolean) => void

interface ICheckScope {
  print?: (line: string) => void
  __r?: (id: number) => unknown
  __hermesCheck?: { startIds: number[]; contextId: number; mathId: number }
  ErrorUtils?: {
    setGlobalHandler: (handler: Handler) => void
    reportFatalError: (e: unknown) => void
  }
}

const scope = globalThis as ICheckScope

afterEach(() => {
  delete scope.print
  delete scope.__r
  delete scope.__hermesCheck
  delete scope.ErrorUtils
})

const runEpilogue = async ({ startModule }: { startModule: () => void }) => {
  const lines: string[] = []
  let handler: Handler = () => {}
  scope.ErrorUtils = {
    setGlobalHandler: (next) => {
      handler = next
    },
    reportFatalError: (error) => handler(error, true),
  }
  const routes = Object.assign((_key: string) => ({ default: () => null }), {
    keys: () => ['./a.tsx'],
  })
  const drawing = { inner: '<path/>', widthEx: 1, heightEx: 1 }
  const modules: Record<number, () => unknown> = {
    1: startModule,
    2: () => routes,
    3: () => ({ mathSvgOf: () => drawing }),
  }
  scope.print = (line) => lines.push(line)
  scope.__r = (id) => modules[id]?.()
  scope.__hermesCheck = { startIds: [1], contextId: 2, mathId: 3 }
  const source = await Bun.file(path.join(import.meta.dir, '..', 'epilogue.js')).text()
  new Function(source)()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return lines.join('\n')
}

test('passes a healthy bundle', async () => {
  const output = await runEpilogue({ startModule: () => {} })
  expect(reportOf({ output, exitCode: 0 })).toEqual({ routes: 1, failures: [] })
})

test('fails on a fatal reported at startup', async () => {
  const output = await runEpilogue({
    startModule: () => scope.ErrorUtils?.reportFatalError(new Error('startup fatal')),
  })
  expect(reportOf({ output, exitCode: 0 }).failures[0]).toStartWith(`${EProbe.Fatal} start 1`)
})

test('fails on a fatal reported in a microtask after the probes finished', async () => {
  const output = await runEpilogue({
    startModule: () => {
      Promise.resolve().then(() => scope.ErrorUtils?.reportFatalError(new Error('late fatal')))
    },
  })
  expect(reportOf({ output, exitCode: 0 }).failures[0]).toContain('late fatal')
})
