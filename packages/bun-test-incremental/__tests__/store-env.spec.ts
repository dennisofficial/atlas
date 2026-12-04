import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ENV_NAMES_MARKER,
  envDigest,
  envValueTags,
  Hasher,
  setEnvNames,
  sha256,
} from '../src/fingerprint'
import { type CacheEntry, ResultStore, SCHEMA } from '../src/store'

const TEST_PATH = 'src/example.test.ts'
const PASSED_AT = '2026-10-20T00:00:00.000Z'

let root: string
let storeDir: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bun-test-incremental-store-env-'))
  storeDir = join(root, 'store')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function store(entry: Partial<CacheEntry> & Pick<CacheEntry, 'envKeys' | 'envDigest'>) {
  mkdirSync(storeDir, { recursive: true })
  const full: CacheEntry = { deps: {}, passedAt: PASSED_AT, durationMs: 1, tests: 1, ...entry }
  writeFileSync(
    join(storeDir, `${sha256(TEST_PATH, 24)}.raw.json`),
    JSON.stringify({ schema: SCHEMA, test: TEST_PATH, entry: full }),
  )
}

function reasonFor(now: NodeJS.ProcessEnv) {
  const result = new ResultStore(storeDir).lookup(TEST_PATH, new Hasher(root), now)
  return result.status === 'miss' ? result.reason : 'hit'
}

function envReason(params: {
  keys: string[]
  recorded: NodeJS.ProcessEnv
  now: NodeJS.ProcessEnv
}) {
  const { keys, recorded, now } = params
  store({
    envKeys: keys,
    envDigest: envDigest(keys, recorded),
    setEnvNames: setEnvNames(keys, recorded),
    envValueTags: envValueTags(keys, recorded),
  })
  return reasonFor(now)
}

describe('ResultStore.lookup env reasons', () => {
  test('names a variable that appeared in the env a spec enumerated', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    expect(envReason({ keys, recorded: { A: '1' }, now: { A: '1', DOCKER_HOST: '1' } })).toBe(
      `changed: env (now set: DOCKER_HOST), since the pass of ${PASSED_AT}`,
    )
  })

  test('names a read variable that is no longer set', () => {
    const keys = ['A', 'B']
    expect(envReason({ keys, recorded: { A: '1', B: '2' }, now: { A: '1' } })).toStartWith(
      'changed: env (now unset: B),',
    )
  })

  test('names the variable whose value changed, never the value', () => {
    const reason = envReason({
      keys: ['A', 'B'],
      recorded: { A: '1', B: '2' },
      now: { A: '1', B: 'secret' },
    })
    expect(reason).toStartWith('changed: env (value changed: B),')
    expect(reason).not.toContain('secret')
  })

  test('names a value change beside a variable that appeared', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    expect(envReason({ keys, recorded: { A: '1' }, now: { A: '2', C: '1' } })).toStartWith(
      'changed: env (now set: C; value changed: A),',
    )
  })

  test('lists five names and counts the rest', () => {
    const keys = [ENV_NAMES_MARKER]
    const now = Object.fromEntries(['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'].map((n) => [n, '1']))
    expect(envReason({ keys, recorded: {}, now })).toStartWith(
      'changed: env (now set: N1, N2, N3, N4, N5 and 2 more),',
    )
  })

  test('falls back to the count when the value tags collide', () => {
    const keys = ['A', 'B']
    const now = { A: '1', B: 'secret' }
    store({
      envKeys: keys,
      envDigest: envDigest(keys, { A: '1', B: '2' }),
      setEnvNames: ['A', 'B'],
      envValueTags: envValueTags(keys, now),
    })
    expect(reasonFor(now)).toStartWith(
      'changed: env (a value of one of 2 variables read by the test),',
    )
  })

  test('keeps the count message for a record written before value tags were stored', () => {
    const keys = ['A']
    store({ envKeys: keys, envDigest: envDigest(keys, { A: '1' }), setEnvNames: ['A'] })
    expect(reasonFor({ A: '2' })).toStartWith(
      'changed: env (a value of one of 1 variables read by the test),',
    )
  })

  test('keeps the count message for a record written before names were stored', () => {
    const keys = ['A']
    store({ envKeys: keys, envDigest: envDigest(keys, { A: '1' }) })
    expect(reasonFor({ A: '2' })).toBe(
      `changed: env (one of 1 variables read by the test), since the pass of ${PASSED_AT}`,
    )
  })
})
