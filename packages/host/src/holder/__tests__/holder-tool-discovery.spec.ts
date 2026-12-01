import { describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  EToolEffect,
  TOOL_SEARCH_NAME,
  ToolDefinition,
  type RecordEvent,
  type ToolOutcome,
} from '@dltech/atlas-core'
import {
  composePlugins,
  definePlugin,
  type ComposedPlugins,
  type Plugin,
} from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession, THREAD_ID, type HolderRig } from './holder-rig'

const BASE_PROBE = 'base_deferred_probe'
const PLUGIN_PROBE = 'plugin_deferred_probe'
const SEARCH_QUERY = 'deferred'

class DeferredProbe extends ToolDefinition {
  readonly description: string
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({ target: z.string() })
  readonly deferred = true
  readonly calls: string[] = []

  constructor(readonly name: string) {
    super()
    this.description = `${name} looks something up through deferred discovery`
  }

  async invoke(): Promise<ToolOutcome> {
    this.calls.push(this.name)
    return { ok: true, output: { served: this.name }, modelText: `${this.name} served` }
  }
}

const probePlugin = (probe: DeferredProbe): Plugin =>
  definePlugin({
    name: 'deferred-probe',
    events: [],
    views: [],
    commands: [],
    pod: { tools: () => [probe], prompts: [] },
    control: { hooks: [], commands: new Map() },
    client: { hooks: [] },
    transport: 'none',
  })

const scriptFor = (name: string): readonly ScriptedModelStep[] => [
  { calls: [{ callId: 'direct', name, input: { target: 'the one' } }] },
  { calls: [{ callId: 'search', name: TOOL_SEARCH_NAME, input: { query: SEARCH_QUERY } }] },
  { text: 'done' },
]

const eventsOf = async (rig: HolderRig): Promise<readonly RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 500, visible: false }))
    .events

const searchTextOf = (events: readonly RecordEvent[]): string => {
  for (const event of events) {
    if (event.type !== 'tool-result' || event.name !== TOOL_SEARCH_NAME) continue
    const output = event.output
    if (typeof output !== 'object' || output === null)
      return typeof output === 'string' ? output : ''
    if ('text' in output && typeof output.text === 'string') return output.text
  }
  return ''
}

const ranTool = (args: { events: readonly RecordEvent[]; name: string }): boolean =>
  args.events.some((event) => event.type === 'tool-result' && event.name === args.name)

const runTurn = async (args: {
  probe: DeferredProbe
  hostTools?: readonly ToolDefinition[] | undefined
  plugins?: ComposedPlugins | undefined
}): Promise<{ rig: HolderRig; model: ScriptedModel; events: readonly RecordEvent[] }> => {
  const model = new ScriptedModel(scriptFor(args.probe.name))
  const rig = await makeRig({
    model: () => model,
    ...(args.hostTools === undefined ? {} : { hostTools: args.hostTools }),
    ...(args.plugins === undefined ? {} : { plugins: args.plugins }),
  })
  await seedSession(rig)
  await rig.post('look it up')
  await rig.holder.start()
  await rig.wake()
  const ended = await flushUntil({
    check: async () => (await eventsOf(rig)).some((event) => event.type === 'turn-ended'),
  })
  expect(ended).toBe(true)
  return { rig, model, events: await eventsOf(rig) }
}

describe('the main runner of a session without plugins', () => {
  it('offers the model one tool_search and hides the deferred declaration', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const { model } = await runTurn({ probe, hostTools: [probe] })

    const names = model.requests[0]?.tools.map((declaration) => declaration.name) ?? []
    expect(names.filter((name) => name === TOOL_SEARCH_NAME)).toEqual([TOOL_SEARCH_NAME])
    expect(names).not.toContain(BASE_PROBE)
  })

  it('dispatches the deferred tool before any search', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const { events } = await runTurn({ probe, hostTools: [probe] })

    expect(probe.calls).toEqual([BASE_PROBE])
    expect(ranTool({ events, name: BASE_PROBE })).toBe(true)
  })

  it('answers a matching search with the deferred tool and its input schema', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const { events } = await runTurn({ probe, hostTools: [probe] })

    const text = searchTextOf(events)
    expect(text).toContain(BASE_PROBE)
    expect(text).toContain('"target"')
  })
})

describe('the main runner of a session with a plugin', () => {
  it('offers the model one tool_search and hides the plugin deferred declaration', async () => {
    const probe = new DeferredProbe(PLUGIN_PROBE)
    const { model } = await runTurn({ probe, plugins: composePlugins([probePlugin(probe)]) })

    const names = model.requests[0]?.tools.map((declaration) => declaration.name) ?? []
    expect(names.filter((name) => name === TOOL_SEARCH_NAME)).toEqual([TOOL_SEARCH_NAME])
    expect(names).not.toContain(PLUGIN_PROBE)
  })

  it('dispatches the plugin deferred tool before any search', async () => {
    const probe = new DeferredProbe(PLUGIN_PROBE)
    const { events } = await runTurn({ probe, plugins: composePlugins([probePlugin(probe)]) })

    expect(probe.calls).toEqual([PLUGIN_PROBE])
    expect(ranTool({ events, name: PLUGIN_PROBE })).toBe(true)
  })

  it('answers a matching search with the plugin deferred tool and its input schema', async () => {
    const probe = new DeferredProbe(PLUGIN_PROBE)
    const { events } = await runTurn({ probe, plugins: composePlugins([probePlugin(probe)]) })

    const text = searchTextOf(events)
    expect(text).toContain(PLUGIN_PROBE)
    expect(text).toContain('"target"')
  })
})
