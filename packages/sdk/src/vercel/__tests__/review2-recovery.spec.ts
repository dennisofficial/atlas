import { expect, test } from 'bun:test'

import { ECrashedCall, settleCrashedCalls } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { eventBodySchema, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'
import { z } from 'zod'

import { createAgent } from '../../index'
import { RandomIds } from '../../ids'
import { sqliteRuntime } from '../../runtime/sqlite'
import { SdkRecord } from '../../store-record'
import { memoryEventStore } from '../../streams/memory'
import { appendProjection, resumePointOfStore } from '../resume-store'

const options = { includeToolResults: true }

test('an SDK approval continuation keeps the tool result renderable on reload', async () => {
  const agent = createAgent({
    model: new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'write', input: { path: 'a' } }] },
      { text: 'done' },
    ]),
    analytics: false,
    tools: {
      write: {
        description: 'write',
        inputSchema: z.object({ path: z.string() }),
        execute: async () => 'written',
        needsApproval: true,
      },
    },
  })
  const asked = await agent.send('write a')
  expect(String(asked.status)).toBe('paused')
  await agent.respondToApproval({ callId: 'c1', approved: true })
  const rows = await agent.history()
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rows.map((row) => ({ id: String(row.id), event: row as never })),
    options,
  })
  const point = await resumePointOfStore({ store, streamId: 's', last: 50, options })
  await agent.close?.()
  expect(
    point.messages
      .flatMap((message) => message.parts)
      .some((part) => part.type === 'dynamic-tool' && part.state === 'output-available'),
  ).toBe(true)
})

test('SDK crash recovery tool-result errors render after their original tool-called row', async () => {
  const threadId = toThreadId('crash-thread')
  const ids = new RandomIds()
  const runtime = sqliteRuntime(':memory:')
  const record = new SdkRecord({
    ids,
    store: { load: (id) => runtime.load(id), append: async () => {} },
    bodySchema: eventBodySchema,
  })
  const lease = await runtime.claim(threadId)
  record.bind({ threadId, lease })
  await record.append({
    threadId,
    runId: toRunId('original'),
    drafts: [
      {
        type: 'tool-called',
        name: 'write',
        callId: toCallId('c1'),
        input: { path: 'a' },
        ordinal: 0,
      },
      { type: 'tool-dispatched', callId: toCallId('c1'), name: 'write' },
    ],
  })
  await settleCrashedCalls({ record, ids, threadId, settleOf: () => ECrashedCall.Interrupt })
  const rows = (await runtime.load(threadId)) as { id: string; type: string; runId: string }[]
  const recovered = rows.find((row) => row.type === 'tool-result')
  expect(recovered).toBeDefined()
  expect(recovered?.runId).not.toBe('original')
  const store = memoryEventStore()
  await appendProjection({
    store,
    streamId: 's',
    rows: rows.map((row) => ({ id: row.id, event: row as never })),
    options,
  })
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options })
  await lease.release()
  await runtime.close()
  expect(point.messages.map((message) => message.id)).toEqual([String(recovered?.runId)])
  expect(point.messages.flatMap((message) => message.parts)).toContainEqual(
    expect.objectContaining({ type: 'dynamic-tool', state: 'output-error' }),
  )
})
