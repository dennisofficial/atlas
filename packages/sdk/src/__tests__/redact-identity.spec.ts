import { describe, expect, test } from 'bun:test'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, ETurnStatus, restoreChat } from '../index'
import type { Redact } from '../redact'
import { scriptedModel } from '../testing'
import { uiMessagesOf } from '../vercel/messages'

const rewriteEveryString: Redact = (value) => (typeof value === 'string' ? `${value}|` : value)

const echo = tool({
  description: 'echo',
  inputSchema: z.object({ text: z.string() }),
  execute: async (input): Promise<string> => input.text,
})

const agentOf = () =>
  createAgent({
    model: scriptedModel([{ toolCalls: [{ name: 'echo', input: { text: 'INPUT' } }] }, 'REPLY']),
    tools: { echo },
    redact: rewriteEveryString,
    analytics: false,
  })

type CallRow = { type: string; callId: string }

const callIdsOf = (rows: readonly unknown[]): CallRow[] =>
  rows.flatMap((row) => {
    const value = row as { type?: unknown; callId?: unknown }
    if (typeof value.type !== 'string' || typeof value.callId !== 'string') return []
    return /^tool-/.test(value.type) ? [{ type: value.type, callId: value.callId }] : []
  })

describe('a redactor that rewrites every string keeps the ids it is not allowed to touch', () => {
  test('a turn completes and each call stays paired to its result, live and restored', async () => {
    const agent = agentOf()
    const turn = await agent.send('go')

    expect(turn.status).toBe(ETurnStatus.Completed)

    const rows = [...((await agent.snapshot?.())?.rows ?? [])]
    const calls = callIdsOf(rows)
    const called = calls.filter((row) => row.type === 'tool-called').map((row) => row.callId)
    const results = calls.filter((row) => row.type === 'tool-result').map((row) => row.callId)
    expect(called).toHaveLength(1)
    expect(results).toEqual(called)

    const said = rows.find((row) => row.type === 'assistant-said')
    expect(JSON.stringify(said)).toContain('REPLY|')
    expect((said as { finish?: unknown }).finish).toBe('stop')

    const restored = await restoreChat({
      agent,
      includeToolInputs: true,
      includeToolResults: true,
    })
    const parts = restored.messages
      .flatMap((message) => message.parts)
      .filter((part) => {
        const value = part as { type?: unknown }
        return value.type === 'dynamic-tool' || value.type === 'tool-echo|'
      })
    expect(parts).toHaveLength(1)

    const ui = await uiMessagesOf(rows, { includeToolResults: true })
    expect(JSON.stringify(ui)).toContain('INPUT|')
  })

  test('the live stream carries the same call id on its call and its result', async () => {
    const agent = agentOf()
    const seen: { type: string; callId: string }[] = []
    const pump = (async () => {
      for await (const event of agent.events()) {
        const value = event as {
          type: string
          event?: { type?: string; callId?: unknown }
        }
        if (value.type === 'turn-end') return
        const row = value.type === 'event' ? value.event : undefined
        if (typeof row?.callId !== 'string') continue
        if (row.type === 'tool-called' || row.type === 'tool-result')
          seen.push({ type: row.type, callId: row.callId })
      }
    })()
    await agent.send('go')
    await pump
    const called = seen.filter((entry) => entry.type === 'tool-called').map((entry) => entry.callId)
    const results = seen
      .filter((entry) => entry.type === 'tool-result')
      .map((entry) => entry.callId)
    expect(called).toHaveLength(1)
    expect(results).toEqual(called)
  })
})
