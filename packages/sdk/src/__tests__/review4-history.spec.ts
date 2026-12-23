import { expect, test } from 'bun:test'
import { z } from 'zod'

import {
  createEventBodySchema,
  createRecordEventSchema,
  eventBodySchema,
  saidBody,
  toRunId,
  toThreadId,
} from '@dltech/atlas-core'

import { RandomIds } from '../ids'
import { recordLogOf } from '../record-log'
import { sqliteRuntime } from '../runtime/sqlite'
import { SdkRecord } from '../store-record'

const custom = z.object({ type: z.literal('removed.plugin'), value: z.string() })

test('a valid SDK writer after removing a plugin keeps its next row readable as a suffix', async () => {
  const runtime = sqliteRuntime(':memory:')
  const threadId = toThreadId('t')
  const runId = toRunId('r')
  const store = { load: (id: typeof threadId) => runtime.load(id), append: async () => {} }
  const old = new SdkRecord({
    ids: new RandomIds(),
    store,
    bodySchema: createEventBodySchema({ pluginBodies: [custom] }),
    recordSchema: createRecordEventSchema({ pluginBodies: [custom] }),
  })
  let lease = await runtime.claim(threadId)
  old.bind({ threadId, lease })
  await old.append({
    threadId,
    runId,
    drafts: [saidBody({ text: 'one' }), saidBody({ text: 'two' })],
  })
  await old.appendBodies({ threadId, runId, drafts: [{ type: 'removed.plugin', value: 'old' }] })
  await old.append({ threadId, runId, drafts: [saidBody({ text: 'four' })] })
  await lease.release()
  const schema = createRecordEventSchema()
  const next = new SdkRecord({
    ids: new RandomIds(),
    store,
    bodySchema: eventBodySchema,
    recordSchema: schema,
  })
  lease = await runtime.claim(threadId)
  next.bind({ threadId, lease })
  await next.append({ threadId, runId, drafts: [saidBody({ text: 'five' })] })
  await lease.release()
  const events = (await runtime.loadAfter?.(threadId, 1, 1000)) ?? []
  await runtime.close()
  expect(recordLogOf({ schema, events, after: 1 }).map((row) => row.seq)).toEqual([2, 4, 5])
})
