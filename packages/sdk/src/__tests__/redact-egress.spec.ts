import { describe, expect, test } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ETurnStatus } from '@dltech/atlas-agent'
import {
  EFinishReason,
  ERunFailureKind,
  ModelPort,
  type ChunkFilter,
  type ModelStepResult,
} from '@dltech/atlas-core'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, inMemoryStore, type Agent } from '../index'
import { EventHub, type AgentEvent } from '../events'
import { redactSecrets, type Redact } from '../redact'
import { redactStreamOf, safeSplit } from '../redact-stream'
import { httpEventSink } from '../remote/sink'
import { asAiSdkAgent } from '../vercel'
import { toUIMessageStream } from '../vercel/ui-stream'

const SECRET = 'correct-horse-battery-staple-42'

const pieces = [SECRET.slice(0, 11), SECRET.slice(11, 24), SECRET.slice(24)]

const redact = redactSecrets({ values: [SECRET] })

const dividedModelOf = (args: {
  pieces: readonly string[]
  onLast?: (() => void) | undefined
}): ModelPort =>
  new (class extends ModelPort {
    readonly identity = { id: 'divided', modelId: 'divided-1' }
    async step(step: { onChunk?: ChunkFilter | undefined }): Promise<ModelStepResult> {
      step.onChunk?.({ type: 'text-start', id: 't1' })
      for (const [index, piece] of args.pieces.entries()) {
        step.onChunk?.({ type: 'text-delta', id: 't1', text: piece })
        if (index === args.pieces.length - 1) args.onLast?.()
      }
      return {
        parts: [{ type: 'text', text: args.pieces.join('') }],
        toolCalls: [],
        finishReason: EFinishReason.Stop,
      }
    }
  })()

const agentOf = (args: {
  steps?: readonly ScriptedModelStep[]
  tools?: ToolSet
  store?: ReturnType<typeof inMemoryStore>
  model?: ModelPort
}): Agent =>
  createAgent({
    model:
      args.model ?? new ScriptedModel([...(args.steps ?? [{ text: `The key is ${SECRET}.` }])]),
    analytics: false,
    ...(args.tools === undefined ? {} : { tools: args.tools }),
    ...(args.store === undefined ? {} : { store: args.store }),
    redact,
  })

const step = { runId: 'run-1', step: 1, attempt: 0 }

const inputDeltasOf = (bodies: readonly string[]): string => {
  const texts: string[] = []
  for (const body of bodies) {
    const batch = JSON.parse(body) as { events: { chunk?: { type: string; text?: string } }[] }
    for (const event of batch.events)
      if (event.chunk?.type === 'tool-input-delta' && event.chunk.text !== undefined)
        texts.push(event.chunk.text)
  }
  return texts.join('')
}

const textDelta = (id: string, text: string): AgentEvent => ({
  type: 'chunk',
  key: step,
  chunk: { type: 'text-delta', id, text },
})

describe('the redaction egress boundary', () => {
  test('keeps the raw tool input for the loop and redacts it on every read', async () => {
    const store = inMemoryStore()
    const seen: unknown[] = []
    const agent = agentOf({
      store,
      tools: {
        leak: tool({
          description: 'reads a token',
          inputSchema: z.object({ token: z.string() }),
          execute: async ({ token }) => {
            seen.push(token)
            return 'ok'
          },
        }),
      },
      steps: [
        { calls: [{ callId: 'c1', name: 'leak', input: { token: SECRET } }] },
        { text: 'done' },
      ],
    })
    await agent.send('go')

    expect(seen).toEqual([SECRET])
    const raw = JSON.stringify(await store.load('main'))
    expect(raw).toContain(SECRET)
    expect(JSON.stringify(await agent.history())).not.toContain(SECRET)
    expect(JSON.stringify((await agent.snapshot?.())?.rows)).not.toContain(SECRET)
    expect((await agent.lastText()) ?? '').not.toContain(SECRET)
  })

  test('redacts a tool error message and an approval reason before they are stored', async () => {
    const store = inMemoryStore()
    const agent = agentOf({
      store,
      tools: {
        fail: tool({
          description: 'fails with the secret',
          inputSchema: z.object({ token: z.string() }),
          execute: async (): Promise<string> => {
            throw new Error(`refused ${SECRET}`)
          },
        }),
      },
      steps: [
        { calls: [{ callId: 'c1', name: 'fail', input: { token: SECRET } }] },
        { text: 'done' },
      ],
    })
    await agent.send('go')
    const rows = await store.load('main')
    const result = rows.find(
      (row) =>
        typeof row === 'object' && row !== null && 'type' in row && row.type === 'tool-result',
    )
    expect(JSON.stringify(result)).not.toContain(SECRET)
    expect(JSON.stringify(result)).toContain('[redacted]')
  })

  test('holds a secret split across three deltas on the exported event stream', async () => {
    const hub = new EventHub(undefined, redact)
    const seen: string[] = []
    const reading = (async () => {
      for await (const event of hub.events()) {
        if (event.type === 'chunk') {
          const chunk = event.chunk
          if (chunk.type === 'text-delta') seen.push(chunk.text)
        }
        if (event.type === 'turn-end') return
      }
    })()
    for (const piece of pieces) hub.emit(textDelta('t1', piece))
    hub.emit({ type: 'chunk', key: step, chunk: { type: 'text-end', id: 't1' } })
    hub.emit({ type: 'turn-end', outcome: { status: 'completed', runId: 'run-1' } } as AgentEvent)
    await reading

    expect(seen.join('')).not.toContain(SECRET)
    expect(seen.join('')).toBe('[redacted]')
  })

  test('holds a secret split across three tool-input deltas', async () => {
    const hub = new EventHub(undefined, redact)
    const seen: string[] = []
    const reading = (async () => {
      for await (const event of hub.events()) {
        if (event.type === 'chunk') {
          const chunk = event.chunk
          if (chunk.type === 'tool-input-delta') seen.push(chunk.text)
        }
        if (event.type === 'turn-end') return
      }
    })()
    hub.emit({
      type: 'chunk',
      key: step,
      chunk: { type: 'tool-input-start', callId: 'c1', name: 'leak' },
    } as AgentEvent)
    for (const piece of pieces)
      hub.emit({
        type: 'chunk',
        key: step,
        chunk: { type: 'tool-input-delta', callId: 'c1', text: piece },
      } as AgentEvent)
    hub.emit({
      type: 'chunk',
      key: step,
      chunk: { type: 'tool-input-end', callId: 'c1' },
    } as AgentEvent)
    hub.emit({ type: 'turn-end', outcome: { status: 'completed', runId: 'run-1' } } as AgentEvent)
    await reading

    expect(seen.join('')).not.toContain(SECRET)
    expect(seen.join('')).toBe('[redacted]')
  })

  test('holds the same secret on the adapter stream', async () => {
    const agent = agentOf({ steps: [{ text: `The key is ${SECRET}.`, streamMs: 2 }] })
    const adapter = asAiSdkAgent(agent)
    const reply = await adapter.stream({ prompt: 'go' })
    const text: string[] = []
    for await (const part of reply.fullStream) {
      if (part.type === 'text-delta') text.push(part.text)
      if (part.type === 'error') throw part.error
    }
    expect(text.join('')).not.toContain(SECRET)
    expect(text.join('')).toBe('The key is [redacted].')
  })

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
    const fakeFetch = Object.assign(
      async (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        bodies.push(String(init?.body))
        return new Response(null, { status: 204 })
      },
      { preconnect: (_url: string | URL): void => undefined },
    )
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      retries: 0,
      intervalMs: 1,
      redact,
      fetch: fakeFetch,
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

  test('drops a raw failure cause from the outward turn-end', () => {
    const hub = new EventHub(undefined, redact)
    const seen: string[] = []
    hub.on('turn-end', (event) => {
      if (event.outcome.status !== ETurnStatus.Failed) return
      const cause: unknown = event.outcome.cause
      seen.push(event.outcome.message)
      seen.push(cause instanceof Error ? cause.message : String(cause))
    })
    hub.emit({
      type: 'turn-end',
      outcome: {
        status: ETurnStatus.Failed,
        runId: 'run-1',
        message: `failed with ${SECRET}`,
        cause: new Error(`cause ${SECRET}`),
        failure: { kind: ERunFailureKind.Other, message: `detail ${SECRET}` },
      },
    } as AgentEvent)

    expect(seen.join(' ')).not.toContain(SECRET)
    expect(seen.join(' ')).toContain('[redacted]')
  })

  test('redacts a stored field once, not on every read', async () => {
    const shouting: Redact = (value) =>
      typeof value === 'string' ? value.replaceAll('hello', 'hello!') : value
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'hello' }]),
      analytics: false,
      redact: shouting,
    })
    await agent.send('go')

    expect(await agent.lastText()).toBe('hello!')
    expect(JSON.stringify(await agent.history())).not.toContain('hello!!')
  })

  test('flushes held text when the adapter turn is interrupted', async () => {
    let agent: Agent | undefined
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
    const fakeFetch = Object.assign(
      async (_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        bodies.push(String(init?.body))
        return new Response(null, { status: 204 })
      },
      { preconnect: (_url: string | URL): void => undefined },
    )
    const sink = httpEventSink({
      url: 'http://127.0.0.1:1/events',
      streamId: 'thread-1',
      retries: 0,
      intervalMs: 1,
      redact,
      fetch: fakeFetch,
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
})

describe('the stream redactor', () => {
  test('releases a complete token and holds a trailing partial one', () => {
    const stream = redactStreamOf(redact)
    expect(stream.push({ key: 'k', kind: 'text', text: 'the key is corr' })).toBe('the key is ')
    expect(stream.push({ key: 'k', kind: 'text', text: 'ect-horse-battery-staple-42!' })).toBe(
      '[redacted]!',
    )
    expect(stream.flush('k')).toBe('')
  })

  test('holds a bearer keyword until its token is complete', () => {
    expect(safeSplit('Authorization: Bearer ghp_')).toBe('Authorization: '.length)
    const stream = redactStreamOf(redactSecrets())
    expect(stream.push({ key: 'k', kind: 'text', text: 'Authorization: Bearer abc' })).toBe(
      'Authorization: ',
    )
    expect(stream.push({ key: 'k', kind: 'text', text: 'defghijklmnopqrstuvwxyz end' })).toBe(
      'Bearer [redacted] ',
    )
    expect(stream.flush('k')).toBe('end')
  })
})
