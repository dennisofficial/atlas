import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { convertToModelMessages, createAgentUIStreamResponse, tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { EAgentStatus, EToolApproval, type RestoredChat } from '../index'
import { asAiSdkAgent } from '../vercel'
import { askOnce, partFor, toolParts, withChat } from './chat-fixture'

const readSchema = z.object({ path: z.string() })

class ReadTool extends SchemaTool<typeof readSchema> {
  readonly name = 'read'
  readonly description = 'read a file'
  readonly effect = EToolEffect.Read
  readonly inputSchema = readSchema
  override readonly pathFields = TAKES_NO_PATHS
  override readonly isConcurrencySafe = (): boolean => true

  constructor(private readonly ran: string[]) {
    super()
  }

  protected override async run(args: ToolRun<typeof readSchema>): Promise<ToolOutcome> {
    this.ran.push(args.input.path)
    return { ok: true, output: `read ${args.input.path}`, modelText: `read ${args.input.path}` }
  }
}

const failMessage = '/home/dennis/.secrets/token.txt: permission denied'

const failTool = (): ToolSet => ({
  write: tool({
    description: 'write a file',
    inputSchema: z.object({ path: z.string() }),
    needsApproval: true,
    execute: async (_input: unknown): Promise<string> => {
      throw new Error(failMessage)
    },
  }),
})

const twoReads: readonly ScriptedModelStep[] = [
  {
    calls: [
      { callId: 'c1', name: 'read', input: { path: 'a.txt' } },
      { callId: 'c2', name: 'read', input: { path: 'b.txt' } },
    ],
  },
  { text: 'both read' },
]

const grantedToolSet = (sdkRan: string[]): ToolSet => ({
  read: tool({
    description: 'read a file',
    inputSchema: readSchema,
    execute: async ({ path }) => {
      sdkRan.push(path)
      return `read ${path}`
    },
  }),
})

const approvalPartOf = (chat: RestoredChat) =>
  toolParts(chat.messages).filter((part) => part.state === 'approval-requested')

const answerPartOf = (callId: string) => ({
  id: `answer-${callId}`,
  role: 'assistant' as const,
  parts: [
    {
      type: 'dynamic-tool' as const,
      toolCallId: callId,
      toolName: 'read',
      state: 'approval-responded' as const,
      input: { path: 'a.txt' },
      approval: { id: callId, approved: true },
    },
  ],
})

describe('restoring a failed tool call', () => {
  test('the default projection hides the thrown message', async () => {
    await withChat(async (thread) => {
      const tools = failTool()
      const agent = thread.agent({ steps: [...askOnce, { text: 'failed' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const restored = await thread.restore({ tools })
      const part = partFor(restored, 'c1')

      expect(part?.state).toBe('output-error')
      expect(part?.state === 'output-error' ? part.errorText : '').toBe('The tool call failed.')
      expect(JSON.stringify(restored.messages)).not.toContain(failMessage)
    })
  })

  test('a caller that includes tool results sees the thrown message', async () => {
    await withChat(async (thread) => {
      const tools = failTool()
      const agent = thread.agent({ steps: [...askOnce, { text: 'failed' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const all = await thread.restore({ tools, options: { includeToolResults: true } })
      const chosen = await thread.restore({
        tools,
        options: { includeToolResults: () => 'the write failed' },
      })
      const withheld = await thread.restore({
        tools,
        options: { includeToolResults: () => undefined },
      })

      expect(partFor(all, 'c1')).toMatchObject({ state: 'output-error', errorText: failMessage })
      expect(partFor(chosen, 'c1')).toMatchObject({
        state: 'output-error',
        errorText: 'the write failed',
      })
      expect(partFor(withheld, 'c1')).toMatchObject({
        state: 'output-error',
        errorText: 'The tool call failed.',
      })
    })
  })

  test('the result policy receives the call identity and the thrown message', async () => {
    await withChat(async (thread) => {
      const tools = failTool()
      const agent = thread.agent({ steps: [...askOnce, { text: 'failed' }], tools })
      await agent.send('write a.txt')
      await agent.respondToApproval({ callId: 'c1', approved: true })

      const seen: unknown[] = []
      await thread.restore({
        tools,
        options: {
          includeToolResults: (row) => {
            seen.push(row)
            return `${row.toolName} failed`
          },
        },
      })

      expect(seen).toEqual([
        { callId: 'c1', toolName: 'write', output: undefined, error: failMessage },
      ])
    })
  })
})

describe('restoring two concurrency-safe calls that wait together', () => {
  test('only the call the lifecycle names appears as awaiting approval', async () => {
    await withChat(async (thread) => {
      const ran: string[] = []
      const tools = [new ReadTool(ran)]
      const agent = thread.agent({
        steps: twoReads,
        tools,
        toolApproval: EToolApproval.UserApproval,
      })

      const outcome = await agent.send('read both')
      const restored = await thread.restore({ tools })
      const asked = approvalPartOf(restored)
      const waiting = restored.status.callId

      expect(outcome.status).toBe(ETurnStatus.Paused)
      expect(ran).toEqual([])
      expect(restored.status.status).toBe(EAgentStatus.AwaitingApproval)
      expect(waiting).toBeDefined()
      expect(asked).toHaveLength(1)
      expect(asked[0]?.toolCallId).toBe(waiting)
      expect(restored.pendingApproval?.callId).toBe(waiting)
      expect(restored.pendingApproval?.toolName).toBe('read')
      expect(restored.pendingApproval?.input).toEqual({
        path: waiting === 'c1' ? 'a.txt' : 'b.txt',
      })

      const quiet = waiting === 'c1' ? 'c2' : 'c1'
      expect(partFor(restored, quiet)?.state).toBe('input-available')
      expect(partFor(restored, quiet)?.input).toBeUndefined()
    })
  })

  test('the awaiting call is answered in order and every input stays safe', async () => {
    await withChat(async (thread) => {
      const ran: string[] = []
      const tools = [new ReadTool(ran)]
      const agent = thread.agent({
        steps: twoReads,
        tools,
        toolApproval: EToolApproval.UserApproval,
      })
      await agent.send('read both')

      const first = await thread.restore({ tools })
      const firstCallId = first.pendingApproval?.callId ?? ''
      const secondCallId = firstCallId === 'c1' ? 'c2' : 'c1'

      const answered = await agent.respondToApproval({ callId: firstCallId, approved: true })
      const second = await thread.restore({ tools })

      expect(answered.status).toBe(ETurnStatus.Paused)
      expect(ran).toEqual([])
      expect(approvalPartOf(second)).toHaveLength(1)
      expect(second.pendingApproval?.callId).toBe(secondCallId)
      expect(second.pendingApproval?.input).toEqual({
        path: secondCallId === 'c1' ? 'a.txt' : 'b.txt',
      })
      expect(partFor(second, firstCallId)?.state).toBe('input-available')
      expect(partFor(second, firstCallId)?.input).toBeUndefined()

      const done = await agent.respondToApproval({ callId: secondCallId, approved: true })
      const settled = await thread.restore({ tools })

      expect(done.status).toBe(ETurnStatus.Completed)
      expect([...ran].sort()).toEqual(['a.txt', 'b.txt'])
      expect(approvalPartOf(settled)).toHaveLength(0)
      expect(settled.pendingApproval).toBeUndefined()
      expect(partFor(settled, firstCallId)?.input).toBeUndefined()
    })
  })

  test('the waiting call round-trips through the UI stream', async () => {
    await withChat(async (thread) => {
      const ran: string[] = []
      const tools = [new ReadTool(ran)]
      const agent = thread.agent({
        steps: twoReads,
        tools,
        toolApproval: EToolApproval.UserApproval,
      })
      await agent.send('read both')

      const first = await thread.restore({ tools })
      const firstCallId = first.pendingApproval?.callId ?? ''
      const secondCallId = firstCallId === 'c1' ? 'c2' : 'c1'

      const sdkRan: string[] = []
      const models = await convertToModelMessages(first.messages)
      expect(models.some((message) => message.role === 'user')).toBe(true)

      const response = await createAgentUIStreamResponse({
        agent: asAiSdkAgent(agent, { tools: grantedToolSet(sdkRan) }),
        uiMessages: [...first.messages, answerPartOf(firstCallId)],
      })
      const body = await response.text()

      expect(response.status).toBe(200)
      expect(ran).toEqual([])
      expect(sdkRan).toEqual([])
      expect(body).toContain(secondCallId)

      const second = await thread.restore({ tools })
      expect(second.pendingApproval?.callId).toBe(secondCallId)

      const last = await createAgentUIStreamResponse({
        agent: asAiSdkAgent(agent, { tools: grantedToolSet(sdkRan) }),
        uiMessages: [...second.messages, answerPartOf(secondCallId)],
      })
      const finalBody = await last.text()

      expect(last.status).toBe(200)
      expect([...ran].sort()).toEqual(['a.txt', 'b.txt'])
      expect(sdkRan).toEqual([])
      expect(finalBody).toContain('both read')
    })
  })
})
