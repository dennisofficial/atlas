import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { convertToModelMessages } from 'ai'

import { createAgent, EAgentStatus, restoreChat, sqliteRuntime } from '../index'
import { askOnce, partFor, textOf, withChat, writeTool } from './chat-fixture'

describe('restoring a conversation from a stored thread', () => {
  test('the restored messages carry the conversation in order with stable ids', async () => {
    await withChat(async (chat) => {
      await chat.agent({ steps: [{ text: 'Hi there.' }] }).send('Hello.')

      const first = await chat.restore()
      const again = await chat.restore()

      expect(first.messages.map((message) => message.role)).toEqual(['user', 'assistant'])
      expect(first.messages.map(textOf)).toEqual(['Hello.', 'Hi there.'])
      expect(first.messages.map((message) => message.id)).toEqual(
        again.messages.map((message) => message.id),
      )
      expect(first.messages[0]?.id).not.toBe(first.messages[1]?.id)
      expect(first.messages).toEqual(again.messages)
      expect(first.status.status).toBe(EAgentStatus.Completed)
    })
  })

  test('a first restore reads one snapshot without creating an empty database', async () => {
    const path = join(tmpdir(), `atlas-read-${crypto.randomUUID()}.sqlite`)
    const runtime = sqliteRuntime(path)
    try {
      const agent = createAgent({ runtime, model: new ScriptedModel([]) })
      const chat = await restoreChat({ agent })
      expect(chat.status.status).toBe(EAgentStatus.Idle)
      expect(chat.messages).toEqual([])
      expect(existsSync(path)).toBe(false)
    } finally {
      await runtime.close()
    }
  })

  test('restoring reads the stored thread without a model call', async () => {
    await withChat(async (chat) => {
      const model = new ScriptedModel([{ text: 'Hi there.' }])
      await chat.agentOn({ model }).send('Hello.')

      const reader = new ScriptedModel([])
      await chat.restore({ model: reader })

      expect(reader.requests).toHaveLength(0)
      expect(model.requests).toHaveLength(1)
    })
  })

  test('the restored messages convert to model messages for useChat', async () => {
    await withChat(async (chat) => {
      await chat.agent({ steps: [{ text: 'Hi there.' }] }).send('Hello.')

      const messages = await convertToModelMessages((await chat.restore()).messages)

      expect(messages.some((message) => message.role === 'user')).toBe(true)
    })
  })

  test('a pending approval carries its stored tool name and input', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      await chat.agent({ steps: askOnce, tools }).send('write a.txt')

      const restored = await chat.restore({ tools })
      const part = partFor(restored, 'c1')

      expect(restored.status.status).toBe(EAgentStatus.AwaitingApproval)
      expect(restored.status.callId).toBe('c1')
      expect(restored.pendingApproval).toMatchObject({
        callId: 'c1',
        toolName: 'write',
        input: { path: 'a.txt' },
      })
      expect(restored.pendingApproval?.reason.length).toBeGreaterThan(0)
      expect(part).toMatchObject({
        toolName: 'write',
        state: 'approval-requested',
        input: { path: 'a.txt' },
      })
      expect(part?.approval?.id).toBe('c1')
      expect(ran).toEqual([])
    })
  })
})
