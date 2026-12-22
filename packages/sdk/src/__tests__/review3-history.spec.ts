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

import { createAgent } from '../index'
import { RandomIds } from '../ids'
import { recordLogOf } from '../record-log'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { sqliteRuntime } from '../runtime/sqlite'
import { SdkRecord } from '../store-record'

const custom = z.object({ type: z.literal('removed.plugin'), value: z.string() })

test('a valid persisted log with a removed plugin can still provide a history suffix', async () => {
  const runtime = sqliteRuntime(':memory:')
  const threadId = toThreadId('t')
  const runId = toRunId('r')
  const record = new SdkRecord({
    ids: new RandomIds(),
    store: { load: (id) => runtime.load(id), append: async () => {} },
    bodySchema: createEventBodySchema({ pluginBodies: [custom] }),
    recordSchema: createRecordEventSchema({ pluginBodies: [custom] }),
  })
  const lease = await runtime.claim(threadId)
  record.bind({ threadId, lease })
  await record.append({
    threadId,
    runId,
    drafts: [saidBody({ text: 'one' }), saidBody({ text: 'two' })],
  })
  await record.appendBodies({
    threadId,
    runId,
    drafts: [{ type: 'removed.plugin', value: 'old content' }],
  })
  await record.append({ threadId, runId, drafts: [saidBody({ text: 'four' })] })
  await lease.release()
  const agent = createAgent({ model: new ScriptedModel([]), runtime, threadId, analytics: false })
  try {
    const all = await agent.history()
    expect(all.map((row) => row.seq)).toEqual([1, 2, 4])
    await expect(
      agent.history({ after: 1 }).then((rows) => rows.map((row) => row.seq)),
    ).resolves.toEqual([2, 4])
  } finally {
    await agent.close?.()
    await runtime.close()
  }
})

test('an invalid chain link is still rejected by a suffix read', async () => {
  const runtime = sqliteRuntime(':memory:')
  const threadId = toThreadId('bad')
  const record = new SdkRecord({
    ids: new RandomIds(),
    store: { load: (id) => runtime.load(id), append: async () => {} },
    bodySchema: eventBodySchema,
  })
  const lease = await runtime.claim(threadId)
  record.bind({ threadId, lease })
  await record.append({
    threadId,
    runId: toRunId('r'),
    drafts: [saidBody({ text: 'one' }), saidBody({ text: 'two' }), saidBody({ text: 'three' })],
  })
  await lease.release()
  const rows = (await runtime.load(threadId)) as Array<Record<string, unknown>>
  await runtime.close()
  const schema = createRecordEventSchema()
  const tampered = [rows[1], { ...rows[2], prevHash: 'not-the-previous-hash' }]
  expect(() => recordLogOf({ schema, events: tampered, after: 1 })).toThrow('continuous chain')
})
