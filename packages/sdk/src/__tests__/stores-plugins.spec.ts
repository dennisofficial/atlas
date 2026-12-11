import { describe, expect, test } from 'bun:test'
import { appendFile, mkdtemp, readFile } from 'node:fs/promises'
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
import {
  EMPTY_CONTROL,
  definePlugin,
  type PluginPodContext,
  type PodSlot,
} from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { EAgentEvent, createAgent, fileStore, webPlugin } from '../index'

const emptySchema = z.object({}).strict()

const namesOf = (tools: readonly { name: string }[]): readonly string[] => tools.map((t) => t.name)

class CallTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'caller'
  readonly description = 'touches the daemon'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    await this.ctx.call({ op: 'metrics.subscribe' })
    return { ok: true, output: null, modelText: 'unreachable' }
  }
}

const callerPlugin = definePlugin({
  name: 'caller',
  events: [],
  views: [],
  commands: [],
  pod: {
    prompts: [],
    tools: (ctx: PluginPodContext) => [new CallTool(ctx)],
  } satisfies PodSlot,
  control: EMPTY_CONTROL,
  client: { hooks: [] },
  transport: 'none',
})

class HistoryTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'history'
  readonly description = 'reads the record through the plugin context'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    const log = await this.ctx.history()
    return { ok: true, output: log.map((event) => event.type), modelText: 'read' }
  }
}

const historyPlugin = definePlugin({
  name: 'history',
  events: [],
  views: [],
  commands: [],
  pod: {
    prompts: [],
    tools: (ctx: PluginPodContext) => [new HistoryTool(ctx)],
  } satisfies PodSlot,
  control: EMPTY_CONTROL,
  client: { hooks: [] },
  transport: 'none',
})

describe('stores', () => {
  test('fileStore resumes a thread across agents and skips an unknown row', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'atlas-sdk-'))
    const first = createAgent({
      model: new ScriptedModel([{ text: 'remembered' }]),
      store: fileStore(directory),
      threadId: 'thread-a',
    })
    await first.send('hello')

    const path = join(directory, `${encodeURIComponent('thread-a')}.jsonl`)
    await appendFile(path, `${JSON.stringify({ type: 'not-a-real-event' })}\n`, 'utf8')

    const second = createAgent({
      model: new ScriptedModel([]),
      store: fileStore(directory),
      threadId: 'thread-a',
    })
    const history = await second.history()
    const types = history.map((event) => event.type)

    expect(types).toContain('user-said')
    expect(types).toContain('assistant-said')
    expect(types).not.toContain('not-a-real-event')
    expect((await readFile(path, 'utf8')).length).toBeGreaterThan(0)
  })
})

describe('plugins', () => {
  test('a plugin tool that touches ctx.call fails with a tool error result', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'caller', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [callerPlugin] })
    const failed: string[] = []
    agent.on(EAgentEvent.Event, (event) => {
      if (event.event.type === 'tool-result' && event.event.error !== undefined)
        failed.push(event.event.name)
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(failed).toEqual(['caller'])
  })

  test('a plugin reads the record through ctx.history as RecordEvents', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'h1', name: 'history', input: {} }] },
      { text: 'done' },
    ])
    const agent = createAgent({ model, plugins: [historyPlugin] })
    const outputs: unknown[] = []
    agent.on(EAgentEvent.Event, (event) => {
      if (event.event.type === 'tool-result' && event.event.name === 'history')
        outputs.push(event.event.output)
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(JSON.stringify(outputs[0])).toContain('user-said')
  })

  test('webPlugin registers the web_search and web_fetch declarations', async () => {
    const model = new ScriptedModel([{ text: 'ok' }])
    const agent = createAgent({ model, plugins: [webPlugin()] })

    const outcome = await agent.send('hi')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const declared = namesOf(model.requests[0]?.tools ?? [])
    expect(declared).toContain('web_search')
    expect(declared).toContain('web_fetch')
  })
})
