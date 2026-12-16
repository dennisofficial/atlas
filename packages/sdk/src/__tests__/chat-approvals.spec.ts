import { describe, expect, test } from 'bun:test'

import {
  createAgentUIStreamResponse,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from 'ai'

import { ETurnStatus } from '../index'
import { asAiSdkAgent } from '../vercel'
import {
  answeredMessages,
  askOnce,
  partFor,
  toolParts,
  twoAsks,
  withChat,
  writeTool,
} from './chat-fixture'

describe('restoring a thread that waits on a tool approval', () => {
  test('a refresh during approval runs nothing and offers no stale answer', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      const paused = await agent.send('write a.txt')

      await chat.restore({ tools })
      const second = await chat.restore({ tools })

      expect(paused.status).toBe(ETurnStatus.Paused)
      expect(ran).toEqual([])
      expect(toolParts(second.messages).some((part) => part.state === 'approval-responded')).toBe(
        false,
      )

      const outcome = await agent.respondToApproval({ callId: 'c1', approved: true })
      expect(outcome.status).toBe(ETurnStatus.Completed)
      expect(ran).toEqual(['a.txt'])
    })
  })

  test('a refreshed approval can be answered through the UI stream', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      const restored = await chat.restore({ tools })

      const response = await createAgentUIStreamResponse({
        agent: asAiSdkAgent(agent, { tools }),
        uiMessages: [
          ...restored.messages,
          {
            id: 'answer',
            role: 'assistant',
            parts: [
              {
                type: 'dynamic-tool',
                toolCallId: 'c1',
                toolName: 'write',
                state: 'approval-responded',
                input: { path: 'a.txt' },
                approval: { id: 'c1', approved: true },
              },
            ],
          },
        ],
      })
      const body = await response.text()

      expect(response.status).toBe(200)
      expect(ran).toEqual(['a.txt'])
      expect(body).toContain('written')
    })
  })

  test('a second approval round reports only the call that waits now', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: twoAsks, tools })
      expect((await agent.send('write both')).status).toBe(ETurnStatus.Paused)
      expect((await agent.respondToApproval({ callId: 'c1', approved: true })).status).toBe(
        ETurnStatus.Paused,
      )

      const restored = await chat.restore({ tools })

      expect(restored.pendingApproval).toMatchObject({
        callId: 'c2',
        toolName: 'write',
        input: { path: 'b.txt' },
      })
      expect(partFor(restored, 'c1')?.state).toBe('input-available')
      expect(partFor(restored, 'c1')?.input).toBeUndefined()
      const messages = answeredMessages(restored)
      expect(lastAssistantMessageIsCompleteWithApprovalResponses({ messages })).toBe(true)
      expect(partFor(restored, 'c2')?.state).toBe('approval-requested')
      expect(partFor(restored, 'c2')?.input).toEqual({ path: 'b.txt' })
      expect(ran).toEqual(['a.txt'])
    })
  })

  test('an answered approval is settled rather than offered again', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const restored = await chat.restore({ tools })

      expect(restored.pendingApproval).toBeUndefined()
      expect(partFor(restored, 'c1')?.state).toBe('input-available')
      expect(toolParts(restored.messages).some((part) => part.state === 'approval-requested')).toBe(
        false,
      )
    })
  })

  test('a denied call is settled as denied', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'not written' }], tools })
      await agent.send('write a.txt')
      const outcome = await agent.respondToApproval({ callId: 'c1', approved: false })

      const restored = await chat.restore({ tools })

      expect(outcome.status).toBe(ETurnStatus.Completed)
      expect(ran).toEqual([])
      expect(restored.pendingApproval).toBeUndefined()
      expect(partFor(restored, 'c1')?.state).toBe('output-denied')
      expect(partFor(restored, 'c1')?.approval?.approved).toBe(false)
    })
  })

  test('a stored tool input is withheld unless the caller opts in', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const plain = await chat.restore({ tools })
      const inputs = await chat.restore({ tools, options: { includeToolInputs: true } })

      expect(partFor(plain, 'c1')?.input).toBeUndefined()
      expect(partFor(inputs, 'c1')?.input).toEqual({ path: 'a.txt' })
    })
  })

  test('a recorded tool result is withheld unless the caller opts in', async () => {
    await withChat(async (chat) => {
      const ran: string[] = []
      const tools = writeTool(ran)
      const agent = chat.agent({ steps: [...askOnce, { text: 'written' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const shown = await chat.restore({ tools, options: { includeToolResults: true } })
      const projected = await chat.restore({
        tools,
        options: {
          includeToolResults: (row) =>
            row.toolName === 'write' ? { written: row.output } : undefined,
        },
      })
      const refused = await chat.restore({
        tools,
        options: { includeToolResults: () => undefined },
      })

      expect(partFor(shown, 'c1')).toMatchObject({
        state: 'output-available',
        output: 'wrote a.txt',
      })
      expect(partFor(projected, 'c1')).toMatchObject({
        state: 'output-available',
        output: { written: 'wrote a.txt' },
      })
      expect(partFor(refused, 'c1')?.state).toBe('input-available')
    })
  })
})
