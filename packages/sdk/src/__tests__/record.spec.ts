import { describe, expect, test } from 'bun:test'

import { eventBodySchema, saidBody, toRunId, toThreadId } from '@dltech/atlas-core'

import { RandomIds } from '../ids'
import { SdkRecord } from '../store-record'
import type { EventStore, StoredEvent } from '../store'

const threadId = toThreadId('thread-seq')
const runId = toRunId('run-seq')

const rowOf = (args: { seq: number; text: string }): Record<string, unknown> => ({
  type: 'user-said',
  text: args.text,
  id: `evt_${args.seq}`,
  seq: args.seq,
  threadId,
  runId,
  depth: 0,
  at: '2020-01-01T00:00:00.000Z',
})

const recordOver = (rows: readonly unknown[]) => {
  const appended: StoredEvent[] = []
  const store: EventStore = {
    load: async () => [...rows],
    append: async ({ events }) => {
      appended.push(...events)
    },
  }
  return {
    record: new SdkRecord({ ids: new RandomIds(), store, bodySchema: eventBodySchema }),
    appended,
  }
}

const seqsOf = (events: readonly { seq: number }[]): number[] => events.map((event) => event.seq)

describe('record seq', () => {
  test('a skipped row does not let a later append reuse its seq', async () => {
    const { record } = recordOver([
      rowOf({ seq: 1, text: 'one' }),
      { id: 'evt_2', seq: 2, threadId, runId, depth: 0, at: '2020-01-01T00:00:00.000Z' },
      rowOf({ seq: 3, text: 'three' }),
    ])

    const appended = await record.append({ threadId, runId, drafts: [saidBody({ text: 'four' })] })

    expect(record.skippedRows()).toBe(1)
    expect(seqsOf(record.eventsOf(threadId))).toEqual([1, 3, 4])
    expect(seqsOf(appended)).toEqual([4])
  })

  test('sequential turns keep strictly increasing seqs', async () => {
    const { record } = recordOver([
      rowOf({ seq: 1, text: 'one' }),
      { id: 'evt_2', seq: 2, threadId, runId, depth: 0, at: '2020-01-01T00:00:00.000Z' },
      rowOf({ seq: 3, text: 'three' }),
    ])

    await record.append({ threadId, runId, drafts: [saidBody({ text: 'four' })] })
    const second = await record.append({
      threadId,
      runId,
      drafts: [saidBody({ text: 'five' }), saidBody({ text: 'six' })],
    })

    expect(seqsOf(second)).toEqual([5, 6])
    expect(seqsOf(record.eventsOf(threadId))).toEqual([1, 3, 4, 5, 6])
  })
})

describe('record serialization', () => {
  test('a delayed first append still persists and stamps [1, 2]', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const appended: StoredEvent[] = []
    let calls = 0
    const store: EventStore = {
      load: async () => [],
      append: async ({ events }) => {
        calls += 1
        if (calls === 1) await gate
        appended.push(...events)
      },
    }
    const record = new SdkRecord({ ids: new RandomIds(), store, bodySchema: eventBodySchema })

    const first = record.append({ threadId, runId, drafts: [saidBody({ text: 'one' })] })
    const second = record.append({ threadId, runId, drafts: [saidBody({ text: 'two' })] })
    release()
    const [firstEvents, secondEvents] = await Promise.all([first, second])

    expect(seqsOf(firstEvents)).toEqual([1])
    expect(seqsOf(secondEvents)).toEqual([2])
    expect(seqsOf(appended)).toEqual([1, 2])
    expect(seqsOf(record.eventsOf(threadId))).toEqual([1, 2])
  })

  test('a failed store append rolls the in-memory history back', async () => {
    let fail = true
    const appended: StoredEvent[] = []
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
      record.append({ threadId, runId, drafts: [saidBody({ text: 'lost' })] }),
    ).rejects.toThrow('disk full')
    expect(record.eventsOf(threadId)).toEqual([])

    const next = await record.append({ threadId, runId, drafts: [saidBody({ text: 'kept' })] })
    expect(seqsOf(next)).toEqual([1])
    expect(seqsOf(record.eventsOf(threadId))).toEqual([1])
  })
})
