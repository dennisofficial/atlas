import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENV_NAMES_MARKER, envDigest, envValueTags, Hasher, setEnvNames } from '../src/fingerprint'

const root = mkdtempSync(join(tmpdir(), 'bun-test-incremental-fingerprint-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const hash = (key: Parameters<Hasher['hash']>[0]) => new Hasher(root).hash(key)

describe('Hasher', () => {
  test.skipIf(process.getuid?.() === 0)(
    'unreadable file hashes to a sentinel instead of throwing',
    () => {
      writeFileSync(join(root, 'locked.txt'), 'secret')
      chmodSync(join(root, 'locked.txt'), 0)
      expect(hash('f:locked.txt')).toBe('unreadable:EACCES')
      chmodSync(join(root, 'locked.txt'), 0o644)
    },
  )

  test('directory listing covers entry types', () => {
    mkdirSync(join(root, 'listed'))
    writeFileSync(join(root, 'listed/x'), '')
    const asFile = hash('d:listed')
    rmSync(join(root, 'listed/x'))
    mkdirSync(join(root, 'listed/x'))
    expect(hash('d:listed')).not.toBe(asFile)
  })

  test('recursive listing covers nested entries but skips node_modules', () => {
    mkdirSync(join(root, 'tree/a/node_modules'), { recursive: true })
    const before = hash('r:tree')
    writeFileSync(join(root, 'tree/a/node_modules/dep.js'), '')
    expect(hash('r:tree')).toBe(before)
    writeFileSync(join(root, 'tree/a/new.txt'), '')
    expect(hash('r:tree')).not.toBe(before)
  })

  test('stat metadata covers size and mode but not timestamps', () => {
    writeFileSync(join(root, 'sized'), 'abcd')
    const before = hash('m:sized')
    utimesSync(join(root, 'sized'), new Date(0), new Date(0))
    expect(hash('m:sized')).toBe(before)
    chmodSync(join(root, 'sized'), 0o755)
    expect(hash('m:sized')).not.toBe(before)
    expect(hash('s:sized')).toBe('file')
  })
})

describe('envDigest', () => {
  test('the names marker covers new variables except session-only ones', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const base = envDigest(keys, { A: '1' })
    expect(envDigest(keys, { A: '1', TERM: 'x', SHLVL: '2' })).toBe(base)
    expect(envDigest(keys, { A: '1', B: '' })).not.toBe(base)
    expect(envDigest(['A'], { A: '1', B: '' })).toBe(envDigest(['A'], { A: '1' }))
  })

  test('a parallel worker id never invalidates a test that enumerates process.env', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const serial = envDigest(keys, { A: '1' })
    expect(envDigest(keys, { A: '1', BUN_TEST_WORKER_ID: '1', JEST_WORKER_ID: '1' })).toBe(serial)
    expect(envDigest(keys, { A: '1', BUN_TEST_WORKER_ID: '2', JEST_WORKER_ID: '2' })).toBe(serial)
  })

  test('per-run CI context never invalidates a test that enumerates process.env', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const base = envDigest(keys, {
      A: '1',
      GITHUB_SHA: 'a',
      RUNNER_TEMP: '/t1',
      ACTIONS_CACHE_URL: 'u1',
    })
    expect(envDigest(keys, { A: '1', GITHUB_SHA: 'b', GITHUB_REF: 'r', RUNNER_TEMP: '/t2' })).toBe(
      base,
    )
  })

  test('the SGX socket of an Azure-hosted runner never invalidates a test that enumerates process.env', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const awsRunner = { A: '1' }
    const azureRunner = { A: '1', SGX_AESM_ADDR: '1' }
    expect(envDigest(keys, azureRunner)).toBe(envDigest(keys, awsRunner))
    expect(setEnvNames(keys, azureRunner)).toEqual(['A'])
  })

  test('the cloud provider a hosted runner names never invalidates a test that enumerates process.env', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const awsRunner = { A: '1', HCA_CLOUD_PROVIDER: 'aws' }
    const azureRunner = { A: '1', HCA_CLOUD_PROVIDER: 'azure' }
    expect(envDigest(keys, azureRunner)).toBe(envDigest(keys, awsRunner))
    expect(setEnvNames(keys, azureRunner)).toEqual(['A'])
  })

  test('the Go and Gradle paths a runner image installs never invalidate a test that enumerates process.env', () => {
    const keys = ['A', ENV_NAMES_MARKER]
    const olderImage = { A: '1', GOROOT_1_27_X64: '/go/1.27.3', GRADLE_HOME: '/gradle-9.2.0' }
    const newerImage = {
      A: '1',
      GOROOT_1_27_X64: '/go/1.27.4',
      GOROOT_1_28_X64: '/go/1.28.0',
      GRADLE_HOME: '/gradle-9.3.0',
    }
    expect(envDigest(keys, newerImage)).toBe(envDigest(keys, olderImage))
    expect(setEnvNames(keys, newerImage)).toEqual(['A'])
  })
})

describe('envValueTags', () => {
  test('tags each set variable the test read with two hex digits, never the value', () => {
    const tags = envValueTags(['TOKEN', 'UNSET', ENV_NAMES_MARKER], {
      TOKEN: 'hunter2',
      OTHER: 'x',
    })
    expect(Object.keys(tags)).toEqual(['TOKEN'])
    expect(tags.TOKEN).toMatch(/^[0-9a-f]{2}$/)
    expect(JSON.stringify(tags)).not.toContain('hunter2')
  })

  test('a changed value moves its tag', () => {
    expect(envValueTags(['A'], { A: '1' }).A).not.toBe(envValueTags(['A'], { A: '2' }).A)
  })
})
