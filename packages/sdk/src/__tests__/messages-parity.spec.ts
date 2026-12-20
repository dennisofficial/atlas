import { describe, expect, test } from 'bun:test'
import { ELane, type RecordEvent } from '@dltech/atlas-core'

import type { AgentEvent } from '../events'
import { applyEventPolicyToRows, type EventPolicy } from '../event-policy'
import { restoreChat, uiMessagesOf, type Agent } from '../index'
import type { ChatMessage, RestoreChatOptions } from '../vercel/chat-types'
import { redactValues } from '../redact'
import { askOnce, withChat, writeTool } from './chat-fixture'
import { PHI, rowOf } from './event-policy-fixture'

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value)) as unknown

const asyncIterableOf = async function* (events: readonly { type: string }[]) {
  for (const event of events) yield event
}

const agentOfRows = (rows: readonly RecordEvent[]): Agent =>
  ({
    snapshot: async () => ({ rows, status: { status: 'completed', pendingInputs: 0 } }),
  }) as unknown as Agent

const userMessagesOf = (messages: readonly ChatMessage[]): ChatMessage[] =>
  messages.filter((message) => message.role === 'user')

const dataPartsOf = (messages: readonly ChatMessage[]) =>
  messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      part.type.startsWith('data-') ? [part as unknown as { type: string; data: unknown }] : [],
    ),
  )

const parityOptions = {
  includeOtherLanes: true,
  includeAttachments: true,
  includeToolInputs: true,
  includeToolResults: true,
} satisfies RestoreChatOptions

describe('uiMessagesOf over stored events returns the thread restoreChat returns', () => {
  test('a multi-turn thread with an inbox lane message, an approval and a tool call', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const agent = chat.agent({
        steps: [
          { text: 'first answer' },
          { text: 'second answer' },
          ...askOnce,
          { text: 'written' },
        ],
        tools: writeTool(ran),
      })
      const recorded: AgentEvent[] = []
      const pump = (async () => {
        let ended = 0
        for await (const event of agent.events()) {
          recorded.push(event)
          if (event.type !== 'turn-end') continue
          ended += 1
          if (ended >= 4) return
        }
      })()

      await agent.send('hello')
      await agent.send({
        text: 'a note from the staff',
        lane: ELane.Agent,
        from: 'alice',
        attachments: [
          {
            id: 'a1',
            name: 'x.png',
            mediaType: 'image/png',
            size: 5,
            content: { store: 'inline', data: 'aGVsbG8=' },
          },
        ],
      })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })
      await pump

      const restored = await restoreChat({ agent, ...parityOptions })
      const posted = recorded.map((event) => plain(event) as { type: string })
      const messages = await uiMessagesOf(asyncIterableOf(posted), parityOptions)

      expect(plain(messages)).toEqual(plain(restored.messages))
      expect(userMessagesOf(messages)).toHaveLength(3)
      expect(userMessagesOf(messages).map((message) => message.id)).toHaveLength(3)
      expect(
        userMessagesOf(messages).map((message) => [message.metadata?.requestId, message.parts]),
      ).toEqual(
        userMessagesOf(restored.messages).map((message) => [
          message.metadata?.requestId,
          message.parts,
        ]),
      )
    })
  })

  test('the same rows as a bare array match the posted events', async () => {
    await withChat(async (chat) => {
      const agent = chat.agent({ steps: [{ text: 'only answer' }] })
      await agent.send('one')

      const rows = (await agent.snapshot?.())?.rows ?? []
      const restored = await restoreChat({ agent })
      const messages = await uiMessagesOf(rows)

      expect(plain(messages)).toEqual(plain(restored.messages))
      expect(userMessagesOf(messages).map((message) => message.role)).toEqual(['user'])
    })
  })
})

describe('a redactor still applies on a reload', () => {
  test('text and tool parts are rewritten before they are returned', async () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    const messages = await uiMessagesOf([rowOf({ type: 'user-said', text: `note ${secret}` })], {
      redact: redactValues([secret]),
    })

    expect(messages[0]?.parts).toEqual([{ type: 'text', text: 'note [redacted]', state: 'done' }])
    expect(JSON.stringify(messages)).not.toContain(secret)
  })
})

describe('a user message under an event policy stays a real user message', () => {
  const approvedPolicy: EventPolicy = {
    includeUserMessages: () => ({ type: 'data-summary', data: { summary: 'safe user summary' } }),
  }

  const saidRow = (): RecordEvent =>
    rowOf({ type: 'user-said', text: PHI, requestId: 'm-1', lane: ELane.Operator })

  test('a summarised row appears with its approved part and no text', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: approvedPolicy })
    const messages = await uiMessagesOf(rows, { includeUserMessages: true })

    expect(messages).toHaveLength(1)
    expect(messages[0]?.role).toBe('user')
    expect(messages[0]?.parts).toEqual([
      { type: 'data-summary', data: { summary: 'safe user summary' } },
    ])
    expect(JSON.stringify(messages)).not.toContain(PHI)
  })

  test('a withheld row leaves no user message, because the row itself is gone', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: {} })

    expect(rows).toEqual([])
    expect(await uiMessagesOf(rows, { includeUserMessages: true })).toEqual([])
  })

  test('the reader option does not change a reload', async () => {
    const rows = [saidRow()]
    const withOption = await uiMessagesOf(rows, { includeUserMessages: true })
    const withoutOption = await uiMessagesOf(rows)

    expect(plain(withOption)).toEqual(plain(withoutOption))
    expect(withOption[0]?.role).toBe('user')
  })

  test('restoreChat and uiMessagesOf agree on a reused row projection', async () => {
    const rows = applyEventPolicyToRows({ rows: [saidRow()], policy: approvedPolicy })
    const restored = await restoreChat({ agent: agentOfRows(rows) })
    const messages = await uiMessagesOf(rows)

    expect(plain(messages)).toEqual(plain(restored.messages))
    expect(dataPartsOf(messages).map((part) => part.data)).toEqual([
      { summary: 'safe user summary' },
    ])
  })
})
