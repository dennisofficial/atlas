import { expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { eventBodySchema, GENESIS_HASH, saidBody, toRunId, toThreadId } from '@dltech/atlas-core'

import { createAgent } from '../index'
import { RandomIds } from '../ids'
import { sqliteRuntime } from '../runtime/sqlite'
import { SdkRecord } from '../store-record'
import type { EventStore, StoredEvent } from '../store'

const threadId = toThreadId('t1')
const runId = toRunId('r1')

test('history after a cursor returns every remaining row past the runtime page', async () => {
  const runtime = sqliteRuntime(':memory:')
  const record = new SdkRecord({
    ids: new RandomIds(),
    store: {
      load: (id) => runtime.load(id),
      append: async () => {},
    },
    bodySchema: eventBodySchema,
  })
  const lease = await runtime.claim(threadId)
  record.bind({ threadId, lease })
  await record.append({
    threadId,
    runId,
    drafts: Array.from({ length: 1010 }, (_, index) => saidBody({ text: `row ${String(index)}` })),
  })
  await lease.release()
  const agent = createAgent({ model: new ScriptedModel([]), runtime, threadId })
  try {
    const whole = await agent.history()
    expect(whole.length).toBe(1010)
    const suffix = await agent.history({ after: 1 })
    expect(suffix.map((row) => row.seq)).toEqual(whole.slice(1).map((row) => row.seq))
  } finally {
    await agent.close?.()
    await runtime.close()
  }
})

test('a rejected commit does not advance the hash the next commit starts from', async () => {
  const appended: StoredEvent[] = []
  let fail = true
  const store: EventStore = {
    load: async () => [],
    append: async ({ events }) => {
      if (fail) {
        fail = false
        throw new Error('disk full')
      }
      appended.push(...events)
    },
  }
  const record = new SdkRecord({ ids: new RandomIds(), store, bodySchema: eventBodySchema })
  await expect(
    record.append({ threadId, runId, drafts: [saidBody({ text: 'not committed' })] }),
  ).rejects.toThrow('disk full')
  await record.append({ threadId, runId, drafts: [saidBody({ text: 'committed' })] })
  expect((appended[0] as { prevHash?: string } | undefined)?.prevHash).toBe(GENESIS_HASH)
})
