import { describe, expect, test } from 'bun:test'

import { workerModuleTypeOf } from '../worker-modules'

describe('worker module types', () => {
  test('maps javascript modules', () => {
    expect(workerModuleTypeOf('_worker/worker.js')).toBe('js')
    expect(workerModuleTypeOf('_worker/worker.mjs')).toBe('js')
    expect(workerModuleTypeOf('_worker/Worker.JS')).toBe('js')
  })

  test('maps a commonjs module', () => {
    expect(workerModuleTypeOf('_worker/worker.cjs')).toBe('cjs')
  })

  test('maps json and wasm modules', () => {
    expect(workerModuleTypeOf('_worker/data.json')).toBe('json')
    expect(workerModuleTypeOf('_worker/math.wasm')).toBe('wasm')
  })

  test('maps every other file to text', () => {
    expect(workerModuleTypeOf('_worker/schema.sql')).toBe('text')
    expect(workerModuleTypeOf('_worker/LICENSE')).toBe('text')
    expect(workerModuleTypeOf('_worker/.env')).toBe('text')
  })

  test('reads the extension of the file, not of a folder', () => {
    expect(workerModuleTypeOf('_worker.js/module')).toBe('text')
  })
})
