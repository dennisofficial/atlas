import { describe, expect, test } from 'bun:test'

import { storedRowsOf } from '../remote/server'
import type { RemoteBatch, RemoteEvent } from '../remote/types'

const row = (type: string, seq: number, extra: Record<string, unknown> = {}): RemoteEvent => ({
  type,
  id: `evt_${String(seq)}`,
  seq,
  ...extra,
})

const batchOf = (events: readonly RemoteEvent[]): RemoteBatch => ({
  streamId: 'trip',
  epoch: 'e1',
  seq: 0,
  events: [...events],
})

describe('storedRowsOf', () => {
  test('unwraps the event envelope and keeps a flat durable row', () => {
    const called = row('tool-called', 2, { callId: 'call_1_0', name: 'bash' })
    const result = row('tool-result', 3, { callId: 'call_1_0', name: 'bash', output: 'ok' })
    const batch = batchOf([{ type: 'event', event: called }, result])

    const rows = storedRowsOf(batch).map(
      (entry) => entry as { type: string; callId?: string; output?: unknown },
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]?.type).toBe('tool-called')
    expect(rows[0]?.callId).toBe('call_1_0')
    expect(rows[1]?.type).toBe('tool-result')
    expect(rows[1]?.output).toBe('ok')
  })

  test('drops the live chunks, the step markers, the turn end and a stream error', () => {
    const batch = batchOf([
      { type: 'chunk', key: { runId: 'r1', step: 1, attempt: 0 }, chunk: { type: 'text-delta' } },
      { type: 'step-start', key: { runId: 'r1', step: 1, attempt: 0 } },
      { type: 'step-end', key: { runId: 'r1', step: 1, attempt: 0 } },
      { type: 'tool-output', output: { callId: 'call_1_0', stream: 'stdout', text: 'ok' } },
      { type: 'turn-end', outcome: { status: 'completed', runId: 'r1' } },
      {
        type: 'stream-error',
        message: 'A stored event was too large to send.',
        dropped: 1,
        seq: 4,
      },
      row('assistant-said', 5),
    ])

    expect(storedRowsOf(batch).map((entry) => entry.type)).toEqual(['assistant-said'])
  })

  test('a resume marker row keeps its place', () => {
    const batch = batchOf([row('resume-marked', 6), row('turn-ended', 7)])

    expect(storedRowsOf(batch).map((entry) => entry.seq)).toEqual([6, 7])
  })
})
