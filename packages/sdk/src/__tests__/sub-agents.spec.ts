import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  toCallId,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, EToolApproval, type Agent } from '../index'
import { subAgentsPlugin, type SubAgentsPluginOptions } from '../sub-agents'

const emptySchema = z.object({}).strict()

const namesOf = (tools: readonly { name: string }[]): readonly string[] =>
  tools.map((declaration) => declaration.name)

const toolResultOf = async (
  agent: Agent,
  name: string,
): Promise<{ output: unknown; error?: { message: string } | undefined }> => {
  const rows = await agent.history()
  const row = rows.findLast((event) => event.type === 'tool-result' && event.name === name)
  if (row?.type !== 'tool-result') throw new Error(`no tool-result for ${name}`)
  return { output: row.output, error: row.error }
}

const parentModel = (callId: string): ScriptedModel =>
  new ScriptedModel([
    { calls: [{ callId, name: 'agent_spawn', input: { brief: 'do the subtask' } }] },
    { text: 'parent done' },
  ])

const pluginOver = (options: Partial<SubAgentsPluginOptions>): SubAgentsPluginOptions => ({
  model: new ScriptedModel([{ text: 'child answer' }]),
  ...options,
})

const writeTool = (ran: () => void) =>
  tool({
    description: 'write a file',
    inputSchema: z.object({ path: z.string() }),
    execute: async ({ path }) => {
      ran()
      return `wrote ${path}`
    },
  })

const waitForAbort = (signal: AbortSignal | undefined): Promise<void> =>
  new Promise<void>((resolve) => {
    if (signal?.aborted === true) {
      resolve()
      return
    }
    signal?.addEventListener('abort', () => resolve(), { once: true })
  })

const blockTool = (aborted: () => void) =>
  tool({
    description: 'block until aborted',
    inputSchema: emptySchema,
    execute: async (_input, { abortSignal }) => {
      await waitForAbort(abortSignal)
      aborted()
      return 'released'
    },
  })

class RecordThreadTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'record_thread'
  readonly description = 'record the thread id'
  readonly effect = EToolEffect.Read
  readonly inputSchema = emptySchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly threadIds: string[]) {
    super()
  }

  protected override async run(args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    this.threadIds.push(args.threadId)
    return { ok: true, output: null, modelText: 'recorded' }
  }
}

describe('subAgentsPlugin', () => {
  test('runs a fresh child and returns its final text', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [subAgentsPlugin(pluginOver({ model: childModel }))],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(await toolResultOf(agent, 'agent_spawn')).toEqual({
      output: 'child answer',
      error: undefined,
    })
    expect(await agent.lastText()).toBe('parent done')
  })

  test('a child gets only its own tools and never the spawn tool', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    let parentToolRan = 0
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      tools: { parent_only: writeTool(() => (parentToolRan += 1)) },
      plugins: [
        subAgentsPlugin(
          pluginOver({
            model: childModel,
            tools: { child_only: writeTool(() => undefined) },
          }),
        ),
      ],
    })

    await agent.send('go')

    const parentTools = namesOf(model.requests[0]?.tools ?? [])
    expect(parentTools).toContain('agent_spawn')
    expect(parentTools).toContain('parent_only')
    expect(namesOf(childModel.requests[0]?.tools ?? [])).toEqual(['child_only'])
    expect(parentToolRan).toBe(0)
  })

  test('each spawn starts a new child agent', async () => {
    const threadIds: string[] = []
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'r1', name: 'record_thread', input: {} }] },
      { text: 'child one' },
      { calls: [{ callId: 'r2', name: 'record_thread', input: {} }] },
      { text: 'child two' },
    ])
    const model = new ScriptedModel([
      { calls: [{ callId: 's1', name: 'agent_spawn', input: { brief: 'one' } }] },
      { calls: [{ callId: 's2', name: 'agent_spawn', input: { brief: 'two' } }] },
      { text: 'parent done' },
    ])
    const agent = createAgent({
      model,
      plugins: [
        subAgentsPlugin({
          model: childModel,
          tools: [new RecordThreadTool(threadIds)],
        }),
      ],
    })

    await agent.send('go')

    expect(threadIds).toHaveLength(2)
    expect(new Set(threadIds).size).toBe(2)
    expect(threadIds.every((id) => id.startsWith('sub-agent-'))).toBe(true)
  })

  test('the parent toolApproval policy gates the spawn', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [subAgentsPlugin(pluginOver({ model: childModel }))],
      toolApproval: { agent_spawn: EToolApproval.UserApproval },
    })

    const paused = await agent.send('go')
    expect(paused.status).toBe(ETurnStatus.Paused)
    if (paused.status !== ETurnStatus.Paused) throw new Error('expected a paused turn')
    expect(paused.callId).toBe(toCallId('s1'))
    expect(childModel.requests).toHaveLength(0)

    const answered = await agent.respondToApproval({ callId: 's1', approved: true })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('parent done')
    expect(childModel.requests).toHaveLength(1)
  })

  test('a child approval policy runs its gated tool', async () => {
    const ran: string[] = []
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'w1', name: 'child_write', input: { path: 'a.txt' } }] },
      { text: 'child wrote' },
    ])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [
        subAgentsPlugin(
          pluginOver({
            model: childModel,
            tools: { child_write: { ...writeTool(() => ran.push('a.txt')), needsApproval: true } },
            toolApproval: { child_write: EToolApproval.Approved },
          }),
        ),
      ],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(ran).toEqual(['a.txt'])
    expect((await toolResultOf(agent, 'agent_spawn')).output).toBe('child wrote')
  })

  test('a child needsApproval pauses the child and the spawn reports a failure', async () => {
    const ran: string[] = []
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'w1', name: 'child_write', input: { path: 'a.txt' } }] },
      { text: 'never reached' },
    ])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [
        subAgentsPlugin(
          pluginOver({
            model: childModel,
            tools: { child_write: { ...writeTool(() => ran.push('a.txt')), needsApproval: true } },
          }),
        ),
      ],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(ran).toEqual([])
    const result = await toolResultOf(agent, 'agent_spawn')
    expect(result.output).toBeUndefined()
    expect(result.error?.message).toContain('paused for approval on "w1"')
  })

  test('a child that exceeds its timeout stops with a failure', async () => {
    const childModel = new ScriptedModel([{ text: 'x'.repeat(80), streamMs: 400 }])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [subAgentsPlugin(pluginOver({ model: childModel, timeoutMs: 20 }))],
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const result = await toolResultOf(agent, 'agent_spawn')
    expect(result.output).toBeUndefined()
    expect(result.error?.message).toContain('timeout')
  })

  test('interrupting the parent forwards cancellation to the child tool', async () => {
    let childToolSawAbort = false
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'block', name: 'block', input: {} }] },
    ])
    const model = parentModel('s1')
    const agent = createAgent({
      model,
      plugins: [
        subAgentsPlugin(
          pluginOver({
            model: childModel,
            tools: { block: blockTool(() => (childToolSawAbort = true)) },
          }),
        ),
      ],
    })

    const pending = agent.send('go')
    await Bun.sleep(40)
    agent.interrupt()
    const outcome = await pending

    expect(outcome.status).toBe(ETurnStatus.Interrupted)
    expect(childToolSawAbort).toBe(true)
  })
})

test('the plugin contributes only the agent_spawn tool', async () => {
  const model = new ScriptedModel([{ text: 'done' }])
  const agent = createAgent({
    model,
    plugins: [subAgentsPlugin(pluginOver({}))],
  })

  await agent.send('go')

  expect(namesOf(model.requests[0]?.tools ?? [])).toEqual(['agent_spawn'])
})
