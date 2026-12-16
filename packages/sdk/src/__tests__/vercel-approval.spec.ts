import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { createAgentUIStreamResponse, tool, type ModelMessage, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, sqliteRuntime, type Agent } from '../index'
import { asAiSdkAgent } from '../vercel'

const database = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-vercel-approval-'))
  return join(directory, 'thread.sqlite')
}

const writeTool = (ran: () => void): ToolSet =>
  ({
    write: {
      ...tool({
        description: 'write a file',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => {
          ran()
          return `wrote ${path}`
        },
      }),
      needsApproval: true,
    },
  }) as unknown as ToolSet

const askOnce = (): readonly ScriptedModelStep[] => [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
]

const agentOver = (args: { db: string; model: ScriptedModel; ran: () => void }): Agent =>
  createAgent({
    model: args.model,
    runtime: sqliteRuntime(args.db),
    tools: writeTool(args.ran),
    analytics: false,
  })

const askedMessages = (args: { approved: boolean }): ModelMessage[] => [
  { role: 'user', content: [{ type: 'text', text: 'write a.txt' }] },
  {
    role: 'assistant',
    content: [
      {
        type: 'tool-call',
        toolCallId: 'c1',
        toolName: 'write',
        input: { path: 'a.txt' },
        providerExecuted: true,
      },
      { type: 'tool-approval-request', approvalId: 'c1', toolCallId: 'c1' },
    ],
  },
  {
    role: 'tool',
    content: [
      {
        type: 'tool-approval-response',
        approvalId: 'c1',
        approved: args.approved,
        providerExecuted: true,
      },
    ],
  },
]

describe('tool approvals over the AI SDK surface', () => {
  test('an approval asks the UI, then the response runs the tool once', async () => {
    const db = await database()
    const ran: string[] = []
    const model = new ScriptedModel([...askOnce(), { text: 'done' }])
    const agent = createAgent({
      model,
      runtime: sqliteRuntime(db),
      tools: writeTool(() => ran.push('c1')),
      analytics: false,
    })
    const sdk = asAiSdkAgent(agent)

    const asked = await sdk.stream({ prompt: 'write a.txt' })
    const askedParts = []
    for await (const part of asked.fullStream) askedParts.push(part)
    const requests = askedParts.filter((part) => part.type === 'tool-approval-request')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ approvalId: 'c1', toolCall: { toolCallId: 'c1' } })
    expect(ran).toEqual([])

    const answered = await sdk.stream({ messages: askedMessages({ approved: true }) })
    const answeredParts = []
    for await (const part of answered.fullStream) answeredParts.push(part)

    expect(ran).toEqual(['c1'])
    expect(answeredParts.filter((part) => part.type === 'tool-call')).toHaveLength(0)
    expect(
      answeredParts.some((part) => part.type === 'tool-result' && part.toolCallId === 'c1'),
    ).toBe(true)
    expect(await answered.text).toBe('done')
    expect((await agent.history()).map((event) => event.type)).toContain('tool-result')
  })

  test('a generation pauses for approval and resumes on the answer', async () => {
    const db = await database()
    const ran: string[] = []
    const model = new ScriptedModel([...askOnce(), { text: 'kept' }])
    const agent = createAgent({
      model,
      runtime: sqliteRuntime(db),
      tools: writeTool(() => ran.push('c1')),
      analytics: false,
    })
    const sdk = asAiSdkAgent(agent)

    const paused = await sdk.generate({ prompt: 'write a.txt' })
    expect(paused.finishReason).toBe('stop')
    expect(paused.content.some((part) => part.type === 'tool-approval-request')).toBe(true)
    expect(ran).toEqual([])

    const resumed = await sdk.generate({ messages: askedMessages({ approved: false }) })
    expect(resumed.text).toBe('kept')
    expect(ran).toEqual([])
    expect((await agent.history()).map((event) => event.type)).toContain('tool-denied')
  })

  test('a denial streams the refusal as a denied tool result', async () => {
    const db = await database()
    const ran: string[] = []
    const model = new ScriptedModel([...askOnce(), { text: 'kept' }])
    const tools = writeTool(() => ran.push('c1'))
    const agent = createAgent({
      model,
      runtime: sqliteRuntime(db),
      tools,
      analytics: false,
    })
    const sdk = asAiSdkAgent(agent, { tools })

    await sdk.generate({ prompt: 'write a.txt' })
    const answered = await sdk.stream({ messages: askedMessages({ approved: false }) })
    const parts = []
    for await (const part of answered.fullStream) parts.push(part)

    const result = parts.find((part) => part.type === 'tool-output-denied')
    expect(result).toMatchObject({ toolCallId: 'c1' })
    expect(parts.some((part) => part.type === 'tool-error')).toBe(false)
    expect(ran).toEqual([])
  })

  test('only the latest user text is sent, earlier user messages are not resent', async () => {
    const db = await database()
    const model = new ScriptedModel([{ text: 'ok' }])
    const sdk = asAiSdkAgent(agentOver({ db, model, ran: () => {} }))

    await sdk.generate({
      messages: [
        { role: 'user', content: 'the older question' },
        { role: 'assistant', content: 'an older answer' },
        { role: 'user', content: 'the latest question' },
      ],
    })

    const sent = JSON.stringify(model.requests[0]?.assembled ?? {})
    expect(sent).toContain('the latest question')
    expect(sent).not.toContain('the older question')
  })

  test('an approval response is not mistaken for new user text', async () => {
    const db = await database()
    const ran: string[] = []
    const model = new ScriptedModel([...askOnce(), { text: 'done' }])
    const agent = createAgent({
      model,
      runtime: sqliteRuntime(db),
      tools: writeTool(() => ran.push('c1')),
      analytics: false,
    })
    const sdk = asAiSdkAgent(agent)
    await sdk.generate({ prompt: 'write a.txt' })

    const answered = await sdk.generate({ messages: askedMessages({ approved: true }) })
    expect(answered.content).toContainEqual(
      expect.objectContaining({ type: 'tool-result', output: 'wrote a.txt' }),
    )
    expect(ran).toEqual(['c1'])
  })

  test('a UI stream surfaces the approval request chunk', async () => {
    const db = await database()
    const sdk = asAiSdkAgent(agentOver({ db, model: new ScriptedModel(askOnce()), ran: () => {} }))

    const response = await createAgentUIStreamResponse({
      agent: sdk,
      uiMessages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'write a.txt' }] }],
    })
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(body).toContain('tool-approval-request')
    expect(body).toContain('c1')
  })

  test('a turn that fails to answer an unknown call rejects the call', async () => {
    const db = await database()
    const sdk = asAiSdkAgent(agentOver({ db, model: new ScriptedModel(askOnce()), ran: () => {} }))
    await sdk.generate({ prompt: 'write a.txt' })

    const messages: ModelMessage[] = [
      {
        role: 'tool',
        content: [{ type: 'tool-approval-response', approvalId: 'other', approved: true }],
      },
    ]
    await expect(sdk.generate({ messages })).rejects.toThrow('not awaiting approval')
  })
})
