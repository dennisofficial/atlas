import { expect, test } from 'bun:test'
import { RUNTIME_TABLE } from '../runtime/schema'
import { inspectSnapshot, lifecycleSql } from '../runtime/sql-lifecycle'
import type { SqlQuery } from '../runtime/sql-runtime'

const inspect = (all: SqlQuery['all']) =>
  inspectSnapshot({
    query: {
      all,
      run: async () => {
        throw new Error('expected only reads')
      },
      get: async () => undefined,
    },
    statements: lifecycleSql({ now: '0' }),
    threadId: 'check',
  })

test('a missing lifecycle table falls back to a read without marks', async () => {
  let snapshots = 0
  const result = await inspect(async (sql) => {
    if (sql.includes(RUNTIME_TABLE.lifecycle)) {
      throw Object.assign(new Error('missing lifecycle relation'), { code: '42P01' })
    }
    snapshots += 1
    return []
  })
  expect(result).toEqual({ events: [], live: false, pendingInputs: 0 })
  expect(snapshots).toBe(1)
})

test('a failed read never masquerades as an idle thread', async () => {
  await expect(
    inspect(async () => {
      throw new Error('connection terminated')
    }),
  ).rejects.toThrow('connection terminated')
})
