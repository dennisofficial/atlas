import { describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  activeDeclarationsOf,
  DEFERRED_TOOLS_SOURCE,
  EPinnedSlot,
  EToolEffect,
  foldHostState,
  initialHostState,
  selectedToolNamesOfState,
  TOOL_SEARCH_NAME,
  ToolDefinition,
  type Assembled,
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
const OTHER_PROBE = 'other_deferred_probe'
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

const discoveredOf = (events: readonly RecordEvent[]): readonly string[] =>
  events.flatMap((event) =>
    event.type === 'tool-result' && event.name === TOOL_SEARCH_NAME
      ? (event.discoveredTools ?? [])
      : [],
  )

const namesOf = (request: { tools: readonly { name: string }[] } | undefined): readonly string[] =>
  request?.tools.map((declaration) => declaration.name) ?? []

const catalogueOf = (request: { assembled: Assembled } | undefined): string =>
  request?.assembled.system.find((block) => block.source === DEFERRED_TOOLS_SOURCE)?.text ?? ''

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

const runSearchThenUse = async (args: {
  probe: DeferredProbe
  other: DeferredProbe
  withHostHooks?: boolean | undefined
}): Promise<{ model: ScriptedModel; events: readonly RecordEvent[] }> => {
  const model = new ScriptedModel([
    { calls: [{ callId: 'search', name: TOOL_SEARCH_NAME, input: { query: args.probe.name } }] },
    { calls: [{ callId: 'use', name: args.probe.name, input: { target: 'after the search' } }] },
    { text: 'done' },
  ])
  const rig = await makeRig({
    model: () => model,
    hostTools: [args.probe, args.other],
    ...(args.withHostHooks === true ? { hooks: {} } : {}),
  })
  await seedSession(rig)
  await rig.post('find it, then use it')
  await rig.holder.start()
  await rig.wake()
  const ended = await flushUntil({
    check: async () => (await eventsOf(rig)).some((event) => event.type === 'turn-ended'),
  })
  expect(ended).toBe(true)
  return { model, events: await eventsOf(rig) }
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

  it('answers a matching search with the deferred tool, and records it as discovered', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const { events } = await runTurn({ probe, hostTools: [probe] })

    const text = searchTextOf(events)
    expect(text).toContain(BASE_PROBE)
    expect(discoveredOf(events)).toEqual([BASE_PROBE])
  })

  it('makes exactly the discovered tool callable on the next step', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const other = new DeferredProbe(OTHER_PROBE)
    const { model } = await runSearchThenUse({ probe, other })

    expect(namesOf(model.requests[0])).not.toContain(BASE_PROBE)
    expect(namesOf(model.requests[1])).toContain(BASE_PROBE)
    expect(namesOf(model.requests[1])).not.toContain(OTHER_PROBE)
    expect(probe.calls).toEqual([BASE_PROBE])
    expect(other.calls).toEqual([])
  })

  it('pins the deferred catalogue for the whole turn and records it once', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const other = new DeferredProbe(OTHER_PROBE)
    const { model, events } = await runSearchThenUse({ probe, other, withHostHooks: true })

    const before = catalogueOf(model.requests[0])
    const after = catalogueOf(model.requests[1])
    expect(before).toContain(BASE_PROBE)
    expect(before).toContain(OTHER_PROBE)
    expect(after).toBe(before)
    const recorded = events.filter(
      (event) => event.type === 'context-loaded' && event.slot === EPinnedSlot.DeferredTools,
    )
    expect(recorded).toHaveLength(1)
  })

  it('re-offers the discovered tool from the record alone, as a cold host would', async () => {
    const probe = new DeferredProbe(BASE_PROBE)
    const other = new DeferredProbe(OTHER_PROBE)
    const { events } = await runSearchThenUse({ probe, other })

    const state = foldHostState({ state: initialHostState, events })
    const offered = activeDeclarationsOf({
      declarations: [probe, other],
      selected: selectedToolNamesOfState(state),
    })

    expect(offered.map((declaration) => declaration.name)).toEqual([BASE_PROBE])
    expect(offered[0]?.inputSchema.safeParse({ target: 'again' }).success).toBe(true)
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

  it('answers a matching search with the plugin deferred tool, and records it as discovered', async () => {
    const probe = new DeferredProbe(PLUGIN_PROBE)
    const { events } = await runTurn({ probe, plugins: composePlugins([probePlugin(probe)]) })

    const text = searchTextOf(events)
    expect(text).toContain(PLUGIN_PROBE)
    expect(discoveredOf(events)).toEqual([PLUGIN_PROBE])
  })
})
