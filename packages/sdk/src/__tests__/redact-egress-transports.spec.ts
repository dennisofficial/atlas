import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import type { Redact } from '../redact'
import { httpEventSink } from '../remote/sink'
import { asAiSdkAgent } from '../vercel'
import { toUIMessageStream } from '../vercel/ui-stream'

import {
  SECRET,
  agentOf,
  dividedModelOf,
  fetchRecorder,
  inputDeltasOf,
  pieces,
  redact,
  step,
  textDelta,
} from './redact-egress-fixture'

describe('the redaction egress boundary', () => {
  test('holds the same secret on the UI stream of a live run', async () => {
    const live = async function* () {
      yield textDelta('t1', pieces[0] ?? '')
      yield textDelta('t1', pieces[1] ?? '')
      yield textDelta('t1', pieces[2] ?? '')
      yield { type: 'chunk', key: step, chunk: { type: 'text-end', id: 't1' } }
      yield { type: 'turn-end', outcome: { status: 'completed', runId: 'run-1' } }
    }
    const stream = toUIMessageStream(live(), { redact })
    const chunks: unknown[] = []
    const reader = stream.getReader()
    for (;;) {
      const next = await reader.read()
      if (next.done === true) break
      chunks.push(next.value)
    }
    const texts = chunks.flatMap((chunk) =>
      typeof chunk === 'object' &&
      chunk !== null &&
      'delta' in chunk &&
      typeof chunk.delta === 'string'
        ? [chunk.delta]
        : [],
    )
    expect(texts.join('')).not.toContain(SECRET)
    expect(texts.join('')).toBe('[redacted]')
  })

  test('holds a secret split across tool-input deltas on the remote sink', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      retries: 0,
      intervalMs: 1,
      redact,
      fetch: fetchRecorder(bodies),
    })
    sink.push({
      type: 'chunk',
      key: step,
      chunk: { type: 'tool-input-start', callId: 'c1', name: 'leak' },
    } as unknown as { type: string })
    for (const piece of pieces)
      sink.push({
        type: 'chunk',
        key: step,
        chunk: { type: 'tool-input-delta', callId: 'c1', text: piece },
      } as unknown as { type: string })
    sink.push({
      type: 'chunk',
      key: step,
      chunk: { type: 'tool-input-end', callId: 'c1' },
    } as unknown as { type: string })
    await sink.close()

    expect(bodies.join('')).not.toContain(SECRET)
    expect(inputDeltasOf(bodies)).toBe('[redacted]')
  })

  test('flushes held text when the adapter turn is interrupted', async () => {
    let agent: ReturnType<typeof agentOf> | undefined
    const model = dividedModelOf({
      pieces: ['correct-hor', 'se-battery-st', 'aple-42 opens the va', 'ult'],
      onLast: () => agent?.interrupt(),
    })
    agent = agentOf({ model })
    const adapter = asAiSdkAgent(agent)
    const streamed = await adapter.stream({ prompt: 'go' })
    const text: string[] = []
    for await (const part of streamed.fullStream) {
      if (part.type === 'text-delta') text.push(part.text)
    }

    expect(text.join('')).toBe('[redacted] opens the vault')
  })

  test('accepts the documented string redactor on the UI stream', async () => {
    const stringRedact: Redact = (value) =>
      typeof value === 'string' ? value.replaceAll(SECRET, '[secret]') : value
    const agent = createAgent({
      model: new ScriptedModel([{ text: `The key is ${SECRET}.` }]),
      analytics: false,
    })
    await agent.send('go')
    const rows = (await agent.snapshot?.())?.rows ?? []
    const stream = toUIMessageStream(rows, { redact: stringRedact })
    const chunks: unknown[] = []
    const reader = stream.getReader()
    for (;;) {
      const next = await reader.read()
      if (next.done === true) break
      chunks.push(next.value)
    }
    expect(JSON.stringify(chunks)).not.toContain(SECRET)
  })

  test('redacts an event the sink is handed directly', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      retries: 0,
      intervalMs: 1,
      redact,
      fetch: fetchRecorder(bodies),
    })
    sink.push({
      type: 'event',
      event: {
        type: 'tool-called',
        callId: 'c1',
        name: 'leak',
        input: { token: SECRET },
        ordinal: 0,
      },
    } as unknown as { type: string })
    await sink.close()
    expect(bodies.join('')).not.toContain(SECRET)
    expect(bodies.join('')).toContain('[redacted]')
  })

  test('redacts a record row the sink is handed directly', async () => {
    const bodies: string[] = []
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      retries: 0,
      intervalMs: 1,
      redact,
      fetch: fetchRecorder(bodies),
    })
    sink.push({
      type: 'assistant-said',
      parts: [{ type: 'text', text: `The key is ${SECRET}.` }],
      id: 'evt-1',
      seq: 1,
      threadId: 'thread-1',
      runId: 'run-1',
      depth: 0,
      at: '2026-12-19T00:00:00.000Z',
    } as unknown as { type: string })
    await sink.close()
    expect(bodies.join('')).not.toContain(SECRET)
    expect(bodies.join('')).toContain('[redacted]')
  })
})
