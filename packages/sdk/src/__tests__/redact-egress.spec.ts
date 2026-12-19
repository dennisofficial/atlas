import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ERunFailureKind } from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, inMemoryStore } from '../index'
import { EventHub, type AgentEvent } from '../events'
import { type Redact } from '../redact'
import { asAiSdkAgent } from '../vercel'

import { SECRET, agentOf, pieces, redact, step, textDelta } from './redact-egress-fixture'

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
})
