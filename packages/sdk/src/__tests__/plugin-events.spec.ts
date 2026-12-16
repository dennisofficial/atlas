import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { createAgent, defineSdkPlugin, fileStore } from '../index'

const emptySchema = z.object({}).strict()
const customBody = z.object({ type: z.literal('custom.event'), detail: z.string() })

type AppendDrafts = Parameters<PluginPodContext['append']>[0]

class AppendTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'append'
  readonly description = 'appends a body to the record'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    private readonly ctx: PluginPodContext,
    private readonly body: unknown,
  ) {
    super()
  }

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    await this.ctx.append([this.body] as unknown as AppendDrafts)
    return { ok: true, output: null, modelText: 'appended' }
  }
}

const pluginAppending = (body: unknown) =>
  defineSdkPlugin({
    name: 'custom',
    events: [customBody],
    tools: (ctx) => [new AppendTool(ctx, body)],
  })

const typesOf = (history: readonly { type: string }[]): string[] =>
  history.map((event) => event.type)

describe('plugin events', () => {
  test('a declared plugin event is stored and shows in history', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'a1', name: 'append', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({
      model,
      plugins: [pluginAppending({ type: 'custom.event', detail: 'kept' })],
    })

    const live: string[] = []
    agent.on('event', ({ event }) => live.push(event.type))
    const outcome = await agent.send('go')
    const history = await agent.history()

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(live).toContain('tool-result')
    expect(live).not.toContain('custom.event')
    expect(typesOf(history)).toContain('custom.event')
  })

  test('a second agent over the same file store restores the plugin event', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'atlas-sdk-events-'))
    const first = createAgent({
      model: new ScriptedModel([
        { calls: [{ callId: 'a1', name: 'append', input: {} }] },
        { text: 'done' },
      ]),
      plugins: [pluginAppending({ type: 'custom.event', detail: 'persisted' })],
      store: fileStore(directory),
      threadId: 'events-thread',
    })
    await first.send('go')

    const second = createAgent({
      model: new ScriptedModel([]),
      plugins: [pluginAppending({ type: 'custom.event', detail: 'unused' })],
      store: fileStore(directory),
      threadId: 'events-thread',
    })
    const history = await second.history()

    expect(typesOf(history)).toContain('custom.event')
    expect(JSON.stringify(history)).toContain('persisted')
  })

  test('an undeclared event rejects ctx.append and surfaces as a tool error', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'a1', name: 'append', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [pluginAppending({ type: 'nope' })] })
    const failures: string[] = []
    agent.on('event', (event) => {
      if (event.event.type === 'tool-result' && event.event.error !== undefined) {
        failures.push(event.event.error.message)
      }
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(failures.join(' ')).toContain('not declared')
  })
})
