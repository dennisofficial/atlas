import { describe, expect, it } from 'bun:test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { RECORD_ONLY_TYPES } from '../../event'
import { encodeHostState } from '../codec'
import { HOST_FOLD_VERSION, foldHostState, foldVersionOf, initialHostState } from '../host-state'
import { goldenLogOf } from './golden-log'

const GOLDEN_PATH = join(import.meta.dir, '..', 'fixtures', 'host-fold.golden.json')

const digestOfGoldenLog = (): string => {
  const encoded = encodeHostState(foldHostState({ state: initialHostState, events: goldenLogOf() }))
  if ('oversize' in encoded) throw new Error('the golden log folds to an oversize state')
  return encoded.digest
}

describe('HOST_FOLD_VERSION', () => {
  it('covers every record event type in the fixed log', () => {
    const types = new Set(goldenLogOf().map((event) => event.type))
    const missing = [...RECORD_ONLY_TYPES].filter((type) => !types.has(type))
    expect(missing).toEqual([])
  })

  it('moves with the digest of the folded fixed log', () => {
    const digest = digestOfGoldenLog()
    if (process.env.UPDATE_FOLD_GOLDEN === '1') {
      writeFileSync(
        GOLDEN_PATH,
        `${JSON.stringify({ version: HOST_FOLD_VERSION, digest }, null, 2)}\n`,
      )
    }
    const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as {
      version: number
      digest: string
    }
    if (golden.digest !== digest) {
      const hint =
        golden.version === HOST_FOLD_VERSION
          ? 'bump HOST_FOLD_VERSION and update the golden (UPDATE_FOLD_GOLDEN=1 bun test fold-version)'
          : 'update the golden (UPDATE_FOLD_GOLDEN=1 bun test fold-version)'
      throw new Error(`the host fold changed: ${hint}`)
    }
    expect(golden.version).toBe(HOST_FOLD_VERSION)
  })

  it('names the version and the sorted plugin views in the fold version', () => {
    const view = (name: string, version?: number) => ({
      name,
      initial: 0,
      fold: (state: number) => state,
      ...(version === undefined ? {} : { version }),
    })
    expect(foldVersionOf({ views: [] })).toBe(`${HOST_FOLD_VERSION}`)
    expect(foldVersionOf({ views: [view('b', 3), view('a')] })).toBe(`${HOST_FOLD_VERSION}:a@1:b@3`)
  })
})
