import { describe, expect, test } from 'bun:test'
import { ELane, type RecordEvent } from '@dltech/atlas-core'

import type { AgentEvent } from '../events'
import { applyEventPolicyToEvents, applyEventPolicyToRows, type EventPolicy } from '../event-policy'
import { createAgent, sqliteRuntime } from '../index'
import type { Agent } from '../types'
import { restoreChat } from '../vercel/chat'
import { uiMessagesOf } from '../vercel/messages'
import { uiMessageStreamResponse } from '../vercel/ui-stream'
import { PHI, rowOf, wrapped } from './event-policy-fixture'
import { pullInbox } from '../remote/inbox'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

const approvedPolicy: EventPolicy = {
  includeUserMessages: () => ({ type: 'data-summary', data: { summary: 'safe user summary' } }),
}

const saidRow = (body?: object): RecordEvent =>
  rowOf({
    type: 'user-said',
    text: PHI,
    requestId: 'm-1',
    lane: ELane.Operator,
    attachments: [
      { mediaType: 'image/png', name: 'x.png', content: { store: 'inline', data: PHI } },
    ],
    ...body,
  })

const dataPartsOf = (messages: readonly { parts: readonly { type: string }[] }[]) =>
  messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      part.type.startsWith('data-') ? [part as unknown as { type: string; data: unknown }] : [],
    ),
  )

const agentOfRows = (rows: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({ rows, status: { status: 'completed', pendingInputs: 0 } }),
  }) as unknown as Agent

describe('a summarised user message leaves only its approved part', () => {
  test('the row keeps the part and loses the text and attachments', () => {
    const [outward] = applyEventPolicyToRows({ rows: [saidRow()], policy: approvedPolicy })
    expect(JSON.stringify(outward)).not.toContain(PHI)
    expect(outward).toMatchObject({
      type: 'user-said',
      id: 'e1',
      requestId: 'm-1',
      text: '',
      policy: {
        userMessage: 'summary',
        part: { type: 'data-summary', data: { summary: 'safe user summary' } },
      },
    })
  })

  test('stored, live and restored readers all show the approved part', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: approvedPolicy })
    const options = { includeUserMessages: true }
    const stored = await uiMessagesOf(rows, options)
    const live = await uiMessagesOf(
      (async function* () {
        for (const row of rows) yield wrapped(row) as { type: string }
        yield { type: 'turn-end' }
      })(),
      options,
    )
    const restored = await restoreChat({ agent: agentOfRows(rows), ...options })
    expect(JSON.stringify(restored)).not.toContain(PHI)
    expect(dataPartsOf(restored.messages).map((part) => part.data)).toEqual([
      { summary: 'safe user summary' },
    ])
    for (const messages of [stored, live]) {
      expect(JSON.stringify(messages)).not.toContain(PHI)
      expect(dataPartsOf(messages).map((part) => part.data)).toEqual([
        { summary: 'safe user summary' },
      ])
    }
  })

  test('the approved part shows even when the reader asks for no user messages', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: approvedPolicy })
    const messages = await uiMessagesOf(rows)
    expect(dataPartsOf(messages).map((part) => part.data)).toEqual([
      { summary: 'safe user summary' },
    ])
  })
})

describe('an included user message carries its request id', () => {
  test('restoreChat exposes the sender id beside the record id', async () => {
    const restored = await restoreChat({ agent: agentOfRows([saidRow()]) })
    expect(restored.messages[0]).toMatchObject({ id: 'e1', metadata: { requestId: 'm-1' } })
  })

  test('the row keeps its text, its attachments and the id the sender gave it', () => {
    const [outward] = applyEventPolicyToRows({
      rows: [saidRow()],
      policy: { includeUserMessages: true },
    })
    expect(outward).toMatchObject({ type: 'user-said', text: PHI, requestId: 'm-1' })
    expect(JSON.stringify(outward)).toContain('x.png')
  })

  test('pullInbox carries the inbox id through the stream and the projection', async () => {
    const runtime = sqliteRuntime(':memory:')
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'ok' }]),
      runtime,
      threadId: 't1',
      analytics: false,
    })
    const inbox = Object.assign(
      async (input: string | URL | Request): Promise<Response> => {
        const url = new URL(String(input))
        if (url.pathname.endsWith('/inbox')) {
          return Response.json({ messages: [{ id: 'm-7', text: 'hello' }] })
        }
        return new Response(null, { status: 204 })
      },
      { preconnect: (_url: string | URL): void => undefined },
    )
    try {
      await pullInbox({ url: 'http://app.test/inbox', streamId: 't1', agent, fetch: inbox })
      await agent.send('go')
      const rows = await agent.history()
      const said = rows.filter((row) => row.type === 'user-said')
      expect(said.map((row) => row.requestId)).toEqual(['m-7', undefined])

      const streamed = await uiMessageStreamResponse(rows, { includeUserMessages: true }).text()
      expect(streamed).toContain('"requestId":"m-7"')
      const messages = await uiMessagesOf(rows)
      expect(
        messages
          .filter((message) => message.role === 'user')
          .map((message) => message.metadata?.requestId),
      ).toContain('m-7')
    } finally {
      await runtime.close()
    }
  })
})

describe('a withheld user message is dropped', () => {
  test('no reader sees the row or calls its mapper', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: {} })
    expect(rows).toEqual([])
    const events = applyEventPolicyToEvents({
      events: [wrapped(saidRow()) as AgentEvent],
      policy: {},
    })
    expect(events).toEqual([])
    const live = await uiMessagesOf(
      (async function* () {
        for (const event of events) yield event as { type: string }
        yield { type: 'turn-end' }
      })(),
    )
    expect(live).toEqual([])
    expect(JSON.stringify(live)).not.toContain(PHI)
  })
})
