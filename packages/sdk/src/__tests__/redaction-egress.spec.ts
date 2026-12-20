import { describe, expect, test } from 'bun:test'
import type { RecordEvent } from '@dltech/atlas-core'

import { agentEventEgressOf } from '../redact-event'
import { redactValue, type Redact } from '../redact'
import type { RemoteBatch, RemoteEvent } from '../remote/types'
import { httpEventSink } from '../remote/sink'
import { toUIMessageStream } from '../vercel/ui-stream'
import { uiMessagesOf } from '../vercel/messages'

const SECRET = 'REVIEW_028_SECRET'
const redact: Redact = (value) =>
  typeof value === 'string' ? value.replaceAll(SECRET, '[redacted]') : value

const rowOf = (body: object): RecordEvent =>
  ({
    id: 'e1',
    seq: 1,
    threadId: 't1',
    runId: 'r1',
    depth: 0,
    at: '2026-12-20T00:00:00Z',
    epoch: 0,
    prevHash: 'h',
    ...body,
  }) as RecordEvent

describe('live egress redacts every field', () => {
  test('a nested tool-call input is walked, not passed to the redactor whole', async () => {
    const sent: RemoteEvent[] = []
    const sink = httpEventSink({
      url: 'https://app.test/events',
      streamId: 't1',
      intervalMs: 0,
      retries: 0,
      redact,
      fetch: async (_url, init) => {
        sent.push(...(JSON.parse(String(init?.body)) as RemoteBatch).events)
        return new Response(null, { status: 200 })
      },
    })
    sink.push({
      type: 'chunk',
      key: { runId: 'r1', step: 1, attempt: 0 },
      chunk: {
        type: 'tool-call',
        callId: 'c1',
        name: 'read',
        input: { path: `/workspace/${SECRET}` },
      },
    } as never)
    await sink.close()
    expect(JSON.stringify(sent)).not.toContain(SECRET)
  })

  test('failure metadata strings are redacted', () => {
    const event = {
      type: 'turn-end',
      outcome: {
        status: 'failed',
        runId: 'r1',
        message: 'Failed',
        cause: undefined,
        failure: { kind: 'other', message: 'Failed', providerCode: SECRET },
      },
    }
    const transform = agentEventEgressOf(redact)
    expect(JSON.stringify(transform(event as never))).not.toContain(SECRET)
  })

  test('strings below depth 32 are visited or replaced, never left raw', () => {
    let value: unknown = SECRET
    for (let index = 0; index < 40; index += 1) value = { child: value }
    expect(JSON.stringify(redactValue({ redact, value, kind: 'tool-output' }))).not.toContain(
      SECRET,
    )
  })

  test('a marked summary result is redacted in a live iterable and after projection', async () => {
    const row = rowOf({
      type: 'tool-result',
      callId: 'c1',
      name: 'read',
      output: { summary: SECRET },
      policy: { result: 'summary' },
    })
    const reader = toUIMessageStream(
      (function* () {
        yield row
      })(),
      { redact },
    ).getReader()
    const chunks: unknown[] = []
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      chunks.push(next.value)
    }
    expect(JSON.stringify(chunks)).not.toContain(SECRET)
    const messages = await uiMessagesOf([row] as never, { redact, includeToolResults: true })
    expect(JSON.stringify(messages)).not.toContain(SECRET)
  })
})
