import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  convertToModelMessages,
  createAgentUIStreamResponse,
  tool,
  type ModelMessage,
  type ToolSet,
  type UIMessage,
} from 'ai'
import { z } from 'zod'

import { createAgent, sqliteRuntime, type Agent } from '../index'
import { asAiSdkAgent } from '../vercel'
import { callInputOf } from '../vercel/input'
import { runAtlasTurn } from '../vercel/turn'

const database = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-vercel-history-'))
  return join(directory, 'thread.sqlite')
}

const writeTool = (ran: string[]): ToolSet =>
  ({
    write: {
      ...tool({
        description: 'write a file',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => {
          ran.push(path)
          return `wrote ${path}`
        },
      }),
      needsApproval: true,
    },
  }) as unknown as ToolSet

const twoAsks: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
  { calls: [{ callId: 'c2', name: 'write', input: { path: 'b.txt' } }] },
  { text: 'all written' },
]

const agentOver = (args: { db: string; ran: string[] }): Agent =>
  createAgent({
    model: new ScriptedModel([...twoAsks]),
    runtime: sqliteRuntime(args.db),
    tools: writeTool(args.ran),
    analytics: false,
  })

const historyWithSecondApproval = (): UIMessage[] => [
  { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'write a.txt' }] },
  {
    id: 'm2',
    role: 'assistant',
    parts: [
      {
        type: 'tool-write',
        toolCallId: 'c1',
        state: 'output-available',
        input: { path: 'a.txt' },
        output: 'wrote a.txt',
        approval: { id: 'c1', approved: true },
      },
      { type: 'text', text: 'first done' },
      {
        type: 'tool-write',
        toolCallId: 'c2',
        state: 'approval-responded',
        input: { path: 'b.txt' },
        approval: { id: 'c2', approved: true },
      },
    ],
  },
]

const answersOf = (messages: readonly ModelMessage[]): readonly string[] => {
  const call = callInputOf(messages)
  return call.kind === 'approval' ? call.answers.map((answer) => answer.callId) : []
}

const toolCallOf = (
  parts: readonly { type: string }[],
  toolCallId: string,
): { toolName?: string; input?: unknown } | undefined =>
  parts.find(
    (part) =>
      part.type === 'tool-call' && (part as { toolCallId?: string }).toolCallId === toolCallId,
  ) as { toolName?: string; input?: unknown } | undefined

describe('a UI history that holds more than one approval response', () => {
  test('the converted history keeps every answer in order', async () => {
    const messages = await convertToModelMessages(historyWithSecondApproval())
    expect(answersOf(messages)).toEqual(['c1', 'c2'])
  })

  test('the resumed turn answers only the call the thread is waiting on', async () => {
    const db = await database()
    const ran: string[] = []
    const agent = agentOver({ db, ran })
    const sdk = asAiSdkAgent(agent)

    const first = await sdk.generate({ prompt: 'write a.txt' })
    expect(first.content.some((part) => part.type === 'tool-approval-request')).toBe(true)
    expect(ran).toEqual([])

    const messages = await convertToModelMessages(historyWithSecondApproval())
    const second = await sdk.stream({ messages })
    const parts = []
    for await (const part of second.fullStream) parts.push(part)

    expect(ran).toEqual(['a.txt'])
    const c2 = parts.find(
      (part) => part.type === 'tool-approval-request' && part.approvalId === 'c2',
    )
    expect(c2).toBeDefined()
    expect(toolCallOf(parts, 'c2')).toMatchObject({
      toolName: 'write',
      input: { path: 'b.txt' },
    })
    expect(parts.some((part) => part.type === 'tool-result' && part.toolCallId === 'c1')).toBe(true)
    expect(toolCallOf(parts, 'c1')).toBeUndefined()
  })

  test('the next answer runs the second tool once and resumes the turn', async () => {
    const db = await database()
    const ran: string[] = []
    const agent = agentOver({ db, ran })
    const sdk = asAiSdkAgent(agent)

    await sdk.generate({ prompt: 'write a.txt' })
    const messages = await convertToModelMessages(historyWithSecondApproval())
    const second = await sdk.generate({ messages })
    expect(ran).toEqual(['a.txt'])

    const next: UIMessage[] = [
      ...historyWithSecondApproval().slice(0, 1),
      {
        id: 'm3',
        role: 'assistant',
        parts: [
          {
            type: 'tool-write',
            toolCallId: 'c1',
            state: 'output-available',
            input: { path: 'a.txt' },
            output: 'wrote a.txt',
            approval: { id: 'c1', approved: true },
          },
          {
            type: 'tool-write',
            toolCallId: 'c2',
            state: 'approval-responded',
            input: { path: 'b.txt' },
            approval: { id: 'c2', approved: true },
          },
        ],
      },
    ]
    const third = await sdk.generate({ messages: await convertToModelMessages(next) })

    expect(ran).toEqual(['a.txt', 'b.txt'])
    expect(third.text).toBe('all written')
    expect(toolCallOf(second.content as readonly { type: string }[], 'c2')).toMatchObject({
      input: { path: 'b.txt' },
    })
  })

  test('a UI stream response accepts the second approval round', async () => {
    const db = await database()
    const ran: string[] = []
    const agent = agentOver({ db, ran })
    const sdk = asAiSdkAgent(agent, { tools: writeTool(ran) })
    await sdk.generate({ prompt: 'write a.txt' })

    const response = await createAgentUIStreamResponse({
      agent: sdk,
      uiMessages: historyWithSecondApproval(),
    })
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(ran).toEqual(['a.txt'])
    expect(body).toContain('c2')
  })

  test('an answer for a call that is no longer waiting is still rejected', async () => {
    const db = await database()
    const ran: string[] = []
    const sdk = asAiSdkAgent(agentOver({ db, ran }))
    await sdk.generate({ prompt: 'write a.txt' })

    const messages: ModelMessage[] = [
      {
        role: 'tool',
        content: [{ type: 'tool-approval-response', approvalId: 'other', approved: true }],
      },
    ]
    await expect(sdk.generate({ messages })).rejects.toThrow('not awaiting approval')
    expect(ran).toEqual([])
  })

  test('a request cancelled during history loading cannot start work', async () => {
    const agent = agentOver({ db: await database(), ran: [] })
    const controller = new AbortController()
    const result = runAtlasTurn({
      agent,
      call: { kind: 'text', text: 'write a.txt' },
      signal: controller.signal,
      emit: () => {},
    })
    controller.abort()
    await expect(result).rejects.toThrow()
    expect(await agent.history()).toEqual([])
  })

  test('rejected approval submissions leave no listeners on the agent', async () => {
    const agent = agentOver({ db: await database(), ran: [] })
    await agent.send('write a.txt')
    const parts: unknown[] = []
    const answer = { callId: 'c1', approved: true }
    await expect(
      runAtlasTurn({
        agent,
        call: { kind: 'approval', answers: [answer, answer] },
        emit: (part) => parts.push(part),
      }),
    ).rejects.toThrow('more than one')
    const count = parts.length
    await agent.respondToApproval(answer)
    expect(parts).toHaveLength(count)
  })

  test('two answers for the call that is waiting are still rejected', async () => {
    const db = await database()
    const ran: string[] = []
    const sdk = asAiSdkAgent(agentOver({ db, ran }))
    await sdk.generate({ prompt: 'write a.txt' })

    const messages = await convertToModelMessages([
      ...historyWithSecondApproval().slice(0, 1),
      {
        id: 'm4',
        role: 'assistant',
        parts: [
          {
            type: 'tool-write',
            toolCallId: 'c1',
            state: 'approval-responded',
            input: { path: 'a.txt' },
            approval: { id: 'c1', approved: true },
          },
          {
            type: 'tool-write',
            toolCallId: 'c1',
            state: 'approval-responded',
            input: { path: 'a.txt' },
            approval: { id: 'c1', approved: false },
          },
        ],
      },
    ])
    await expect(sdk.generate({ messages })).rejects.toThrow('more than one tool approval response')
    expect(ran).toEqual([])
  })
})
