import { expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { sqliteRuntime } from '../runtime/backends'
import { draft, sqliteBackend, sqlitePath, suite, threadOf } from './runtime-fixtures/backends'

test('rejects a lease shorter than the minimum', () => {
  expect(() => sqliteRuntime({ path: sqlitePath, leaseMs: 50 })).toThrow(RangeError)
  expect(() => sqliteRuntime({ path: sqlitePath, leaseMs: 100 })).not.toThrow()
})

test('starts two sqlite runtimes on one file at the same time', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-runtime-shared-'))
  const path = join(dir, 'shared.sqlite')
  const left = sqliteRuntime(path)
  const right = sqliteRuntime(path)
  const thread = threadOf('concurrent-start')
  try {
    const [leftLease, rightLease] = await Promise.all([
      left.claim(threadOf('concurrent-left')),
      right.claim(threadOf('concurrent-right')),
    ])
    expect(typeof leftLease.renew).toBe('function')
    expect(typeof rightLease.renew).toBe('function')
    const id = await left.enqueue({ threadId: thread, draft: draft('shared') })
    expect(id).toBe(1)
    await leftLease.release()
    await rightLease.release()
  } finally {
    await left.close()
    await right.close()
  }
})

test('serializes two runtimes that name one file by different paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-runtime-alias-'))
  const path = join(dir, 'aliased.sqlite')
  const direct = sqliteRuntime(path)
  const aliased = sqliteRuntime(`${dir}/./aliased.sqlite`)
  const thread = threadOf('alias-serialized')
  try {
    const ids = await Promise.all([
      direct.enqueue({ threadId: thread, draft: draft('first') }),
      aliased.enqueue({ threadId: thread, draft: draft('second') }),
    ])
    expect(ids.sort()).toEqual([1, 2])
  } finally {
    await direct.close()
    await aliased.close()
  }
})

suite(sqliteBackend)
