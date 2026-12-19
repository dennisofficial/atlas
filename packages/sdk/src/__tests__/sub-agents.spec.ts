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

import { createAgent, EToolApproval } from '../index'
import { subAgentsPlugin, type SubAgentsPluginOptions } from '../sub-agents'
import {
  anyText,
  gateOf,
  noticeTextsOf,
  spawnCall,
  toolResultsOf,
  turnWatcherOf,
  until,
  userTextsOf,
} from './sub-agents-rig'

const emptySchema = z.object({}).strict()

const namesOf = (tools: readonly { name: string }[]): readonly string[] =>
  tools.map((declaration) => declaration.name)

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
  test('returns a receipt at once and the answer arrives as a notice', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(pluginOver({ model: childModel }))
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const turns = turnWatcherOf(agent)

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const [result] = await toolResultsOf(agent, 'agent_spawn')
    const receipt = result?.output
    if (typeof receipt !== 'object' || receipt === null) throw new Error('expected a receipt')
    const { agentId, threadId } = receipt as { agentId: string; threadId: string }
    expect(agentId).toBe(threadId)
    expect(agentId.startsWith('sub-agent-')).toBe(true)
    expect(agentId.endsWith(':s1')).toBe(true)
    await turns.next(2)
    expect(anyText(userTextsOf(model, 2), 'child answer')).toBe(true)
    expect(anyText(userTextsOf(model, 2), 'system-notice')).toBe(true)
    expect(anyText(await noticeTextsOf(agent), 'child answer')).toBe(true)
    await plugin.close()
  })

  test('a child gets only its own tools and never the spawn tool', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    let parentToolRan = 0
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(
      pluginOver({ model: childModel, tools: { child_only: writeTool(() => undefined) } }),
    )
    const agent = createAgent({
      model,
      tools: { parent_only: writeTool(() => (parentToolRan += 1)) },
      plugins: [plugin],
      analytics: false,
    })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await turns.next(2)

    const parentTools = namesOf(model.requests[0]?.tools ?? [])
    expect(parentTools).toContain('agent_spawn')
    expect(parentTools).toContain('parent_only')
    expect(namesOf(childModel.requests[0]?.tools ?? [])).toEqual(['child_only'])
    expect(parentToolRan).toBe(0)
    await plugin.close()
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
      { calls: [spawnCall('s1', 'one')] },
      { calls: [spawnCall('s2', 'two')] },
      { text: 'parent done' },
      { text: 'first notice' },
      { text: 'second notice' },
    ])
    const plugin = subAgentsPlugin({
      model: childModel,
      tools: [new RecordThreadTool(threadIds)],
    })
    const agent = createAgent({ model, plugins: [plugin], analytics: false })

    await agent.send('go')
    await until(() => threadIds.length === 2)
    await until(async () => (await noticeTextsOf(agent)).length === 2)

    expect(threadIds).toHaveLength(2)
    expect(new Set(threadIds).size).toBe(2)
    expect(threadIds.every((id) => id.startsWith('sub-agent-'))).toBe(true)
    await plugin.close()
  })

  test('the parent toolApproval policy gates the spawn', async () => {
    const childModel = new ScriptedModel([{ text: 'child answer' }])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(pluginOver({ model: childModel }))
    const agent = createAgent({
      model,
      plugins: [plugin],
      toolApproval: { agent_spawn: EToolApproval.UserApproval },
      analytics: false,
    })
    const turns = turnWatcherOf(agent)

    const paused = await agent.send('go')
    expect(paused.status).toBe(ETurnStatus.Paused)
    if (paused.status !== ETurnStatus.Paused) throw new Error('expected a paused turn')
    expect(paused.callId).toBe(toCallId('s1'))
    expect(childModel.requests).toHaveLength(0)

    const answered = await agent.respondToApproval({ callId: 's1', approved: true })
    expect(answered.status).toBe(ETurnStatus.Completed)
    expect(answered.text).toBe('parent done')
    await turns.next(2)
    expect(childModel.requests).toHaveLength(1)
    await plugin.close()
  })

  test('a child approval policy runs its gated tool', async () => {
    const ran: string[] = []
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'w1', name: 'child_write', input: { path: 'a.txt' } }] },
      { text: 'child wrote' },
    ])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(
      pluginOver({
        model: childModel,
        tools: { child_write: { ...writeTool(() => ran.push('a.txt')), needsApproval: true } },
        toolApproval: { child_write: EToolApproval.Approved },
      }),
    )
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const turns = turnWatcherOf(agent)

    const outcome = await agent.send('go')
    expect(outcome.status).toBe(ETurnStatus.Completed)
    await turns.next(2)

    expect(ran).toEqual(['a.txt'])
    expect(anyText(await noticeTextsOf(agent), 'child wrote')).toBe(true)
    await plugin.close()
  })

  test('a child needsApproval pauses the child and reports the pending call', async () => {
    const ran: string[] = []
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'w1', name: 'child_write', input: { path: 'a.txt' } }] },
      { text: 'never reached' },
    ])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(
      pluginOver({
        model: childModel,
        tools: { child_write: { ...writeTool(() => ran.push('a.txt')), needsApproval: true } },
      }),
    )
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const turns = turnWatcherOf(agent)

    const outcome = await agent.send('go')
    expect(outcome.status).toBe(ETurnStatus.Completed)
    await turns.next(2)

    expect(ran).toEqual([])
    expect(anyText(await noticeTextsOf(agent), 'paused for approval on "w1"')).toBe(true)
    await plugin.close()
  })

  test('a child that exceeds its timeout reports why it stopped', async () => {
    const childModel = new ScriptedModel([{ text: 'x'.repeat(80), streamMs: 400 }])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'do the subtask')] },
      { text: 'parent done' },
      { text: 'after the notice' },
    ])
    const plugin = subAgentsPlugin(pluginOver({ model: childModel, timeoutMs: 20 }))
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const turns = turnWatcherOf(agent)

    const outcome = await agent.send('go')
    expect(outcome.status).toBe(ETurnStatus.Completed)
    await turns.next(2)

    expect(anyText(await noticeTextsOf(agent), 'timeout')).toBe(true)
    await plugin.close()
  })

  test('close interrupts running children and reports nothing', async () => {
    const gate = gateOf()
    gate.expect(2)
    const childModel = new ScriptedModel([
      { calls: [{ callId: 'b1', name: 'gate', input: { name: 'one' } }] },
      { calls: [{ callId: 'b2', name: 'gate', input: { name: 'two' } }] },
    ])
    const model = new ScriptedModel([
      { calls: [spawnCall('s1', 'one'), spawnCall('s2', 'two')] },
      { text: 'parent done' },
    ])
    const plugin = subAgentsPlugin(pluginOver({ model: childModel, tools: { gate: gate.tool } }))
    const agent = createAgent({ model, plugins: [plugin], analytics: false })
    const turns = turnWatcherOf(agent)

    await agent.send('go')
    await gate.opened
    await plugin.close()

    expect([...gate.aborted].sort()).toEqual(['one', 'two'])
    await Bun.sleep(20)
    expect(turns.count()).toBe(1)
    expect(await noticeTextsOf(agent)).toEqual([])
  })
})

test('the plugin contributes only the agent_spawn tool', async () => {
  const model = new ScriptedModel([{ text: 'done' }])
  const agent = createAgent({ model, plugins: [subAgentsPlugin(pluginOver({}))], analytics: false })
  await agent.send('go')
  expect(namesOf(model.requests[0]?.tools ?? [])).toEqual(['agent_spawn'])
})
