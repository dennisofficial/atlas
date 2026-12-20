import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import type { EventPolicy } from '../event-policy'
import { durableEventSink } from '../remote/durable-sink'
import type { RemoteEvent } from '../remote/types'
import { recorderFetch, rowOf, SENTINEL } from './event-policy-fixture'

const STRICT: EventPolicy = {
  includeToolInputs: false,
  includeToolResults: false,
  includeReasoning: false,
  includeUserMessages: false,
  includeErrorText: false,
  includeAssistantText: false,
  includePaths: false,
}

describe('a strict policy on the durable sink', () => {
  test('keeps the sentinel out of a live POST body', async () => {
    const bodies: string[] = []
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      policy: STRICT,
      agent: { history: async () => [] },
      fetch: recorderFetch(bodies),
      intervalMs: 0,
    })
    const key = { runId: 'r1', step: 0, attempt: 0 }
    sink.push({
      type: 'chunk',
      key,
      chunk: { type: 'text-delta', id: 't1', text: SENTINEL },
    } as unknown as RemoteEvent)
    sink.push({
      type: 'chunk',
      key,
      chunk: { type: 'tool-input-delta', callId: 'c1', text: SENTINEL },
    } as unknown as RemoteEvent)
    sink.push({
      type: 'tool-output',
      output: { callId: 'c1', stream: 'stdout', text: SENTINEL },
    } as unknown as RemoteEvent)
    sink.push({
      type: 'turn-end',
      outcome: { status: 'completed', runId: 'r1' },
    } as unknown as RemoteEvent)
    await sink.close()
    expect(bodies.length).toBeGreaterThan(0)
    expect(bodies.join('')).not.toContain(SENTINEL)
  })

  test('keeps the sentinel out of a resent backlog', async () => {
    const bodies: string[] = []
    const rows: Array<RecordEvent & { seq: number }> = [
      {
        ...rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: { command: SENTINEL } }),
        seq: 1,
      },
      {
        ...rowOf({
          type: 'assistant-said',
          parts: [{ type: 'text', id: 'p1', text: SENTINEL }],
        }),
        seq: 2,
      },
      { ...rowOf({ type: 'turn-failed', message: SENTINEL }), seq: 3 },
    ]
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 't1',
      policy: STRICT,
      agent: { history: async () => rows },
      fetch: recorderFetch(bodies),
      intervalMs: 0,
    })
    await sink.close()
    expect(bodies.length).toBeGreaterThan(0)
    expect(bodies.join('')).not.toContain(SENTINEL)
    expect(sink.stats()).toMatchObject({ cursor: 3, pending: 0 })
  })
})
