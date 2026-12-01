import { describe, expect, it } from 'bun:test'

import {
  ECloudSetting,
  ECloudSyncKey,
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  ToolDefinition,
  cloudSyncedOf,
  type CloudSynced,
  type ModelPort,
  type RecordEvent,
  type ThreadId,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import {
  composePlugins,
  definePlugin,
  type Plugin,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import {
  flushUntil,
  makeRig,
  seedSession,
  THREAD_ID,
  type HolderRig,
} from '../../__tests__/holder-rig'

const CHILD_BRIEF = 'CLOUD-SYNC-BRIEF change the Cloud files'
const SPAWN_PROBE = 'cloud_sync_spawn_probe'
const EDIT_PROBE = 'cloud_config'
const FILES_V2: CloudSynced = { [ECloudSyncKey.Files]: { version: '2:20', detail: [] } }

type SyncState = { changed: boolean }

const editSchema = z.strictObject({ change: z.enum(['files', 'none']) })

class SpawnProbe extends ToolDefinition {
  readonly name = SPAWN_PROBE
  readonly description = 'spawn a sub-agent through the crew port'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  async invoke(): Promise<ToolOutcome> {
    const snapshot = await this.ctx.crew.spawn({
      agentType: 'general-purpose',
      intent: 'cloud-sync',
      prompt: CHILD_BRIEF,
    })
    return { ok: true, output: { agentId: snapshot.agentId }, modelText: 'spawned' }
  }
}

class EditProbe extends SchemaTool<typeof editSchema> {
  readonly name = EDIT_PROBE
  readonly description = 'change a Cloud file mount'
  readonly effect = EToolEffect.Write
  readonly inputSchema = editSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly state: SyncState) {
    super()
  }

  override cloudSettingsChangedBy(input: unknown): readonly ECloudSetting[] {
    const parsed = editSchema.safeParse(input)
    return parsed.success && parsed.data.change === 'files' ? [ECloudSetting.Files] : []
  }

  protected override async run({ input }: ToolRun<typeof editSchema>): Promise<ToolOutcome> {
    this.state.changed = input.change === 'files'
    return { ok: true, output: null, modelText: 'changed' }
  }
}

const cloudProbePlugin = (state: SyncState): Plugin =>
  definePlugin({
    name: 'cloud-sync-probe',
    events: [],
    views: [],
    commands: [],
    pod: {
      childDeny: [SPAWN_PROBE],
      tools: (ctx) => [new SpawnProbe(ctx), new EditProbe(state)],
      prompts: [],
    },
    control: { hooks: [], commands: new Map() },
    client: { hooks: [] },
    transport: 'none',
  })

const eventsIn = async (rig: HolderRig, threadId: string): Promise<RecordEvent[]> =>
  (
    await rig.plane.readEvents({
      threadId: threadId as ThreadId,
      afterSeq: 0,
      limit: 500,
      visible: false,
    })
  ).events

const childIdOf = (events: readonly RecordEvent[]): string | undefined =>
  events.flatMap((event) => (event.type === 'agent-spawned' ? [event.agentId] : []))[0]

const saidTexts = (events: readonly RecordEvent[]): string[] =>
  events.flatMap((event) =>
    event.type === 'assistant-said'
      ? event.parts.flatMap((part) => (part.type === 'text' ? [part.text] : []))
      : [],
  )

type SyncCall = { recorded: CloudSynced; changed: boolean; childResults: number }

const runChildTurn = async (args: {
  change: 'files' | 'none'
}): Promise<{ rig: HolderRig; state: SyncState; calls: SyncCall[]; childId: string }> => {
  const state: SyncState = { changed: false }
  const calls: SyncCall[] = []
  let rig: HolderRig | undefined
  const childResults = async (): Promise<number> => {
    if (rig === undefined) return 0
    const childId = childIdOf(await eventsIn(rig, THREAD_ID))
    if (childId === undefined) return 0
    return (await eventsIn(rig, childId)).filter((event) => event.type === 'tool-result').length
  }
  const parent = new ScriptedModel([
    { calls: [{ callId: 'spawn-1', name: SPAWN_PROBE, input: {} }] },
    { text: 'parent done' },
  ])
  const child = new ScriptedModel([
    { calls: [{ callId: 'edit-1', name: EDIT_PROBE, input: { change: args.change } }] },
    { text: 'child saw it' },
  ])
  const model: ModelPort = {
    identity: parent.identity,
    step: async (request) =>
      request.tools.some((declaration) => declaration.name === SPAWN_PROBE)
        ? parent.step(request)
        : child.step(request),
  }
  const syncCloud = async ({ recorded }: { recorded: CloudSynced }) => {
    calls.push({ recorded, changed: state.changed, childResults: await childResults() })
    if (!state.changed) return undefined
    if (recorded[ECloudSyncKey.Files] !== undefined) return undefined
    return FILES_V2
  }
  const made = await makeRig({
    plugins: composePlugins([cloudProbePlugin(state)]),
    model: () => model,
    syncCloud,
  })
  rig = made
  await seedSession(made)
  await made.holder.start()
  await made.post('change the Cloud files')
  await made.wake()
  const spawned = await flushUntil({
    check: async () => childIdOf(await eventsIn(made, THREAD_ID)) !== undefined,
    clock: made.clock,
    attempts: 400,
  })
  expect(spawned).toBe(true)
  const childId = childIdOf(await eventsIn(made, THREAD_ID))
  if (childId === undefined) throw new Error('no spawn')
  const answered = await flushUntil({
    check: async () => saidTexts(await eventsIn(made, childId)).includes('child saw it'),
    clock: made.clock,
    attempts: 400,
  })
  expect(answered).toBe(true)
  return { rig: made, state, calls, childId }
}

const syncedOf = async (rig: HolderRig): Promise<CloudSynced> =>
  cloudSyncedOf(
    (await rig.events()).flatMap((event) =>
      event.type === 'fact-recorded' && event.key !== undefined && event.kind !== undefined
        ? [{ key: event.key, kind: event.kind, value: event.value }]
        : [],
    ),
  )

describe('a sub-agent that changes Cloud files', () => {
  it('pushes them on the parent log before the child sees its tool result', async () => {
    const run = await runChildTurn({ change: 'files' })

    const pushed = run.calls.filter((call) => call.changed)
    expect(pushed.length).toBeGreaterThan(0)
    const recorded = pushed.find((call) => call.recorded[ECloudSyncKey.Files] === undefined)
    expect(recorded?.childResults).toBe(0)
    expect(await syncedOf(run.rig)).toEqual(FILES_V2)
    const childEvents = await eventsIn(run.rig, run.childId)
    expect(childEvents.some((event) => event.type === 'tool-result')).toBe(true)
    expect(saidTexts(childEvents)).toContain('child saw it')
  }, 30_000)

  it('pushes nothing for a child tool that changes no Cloud file', async () => {
    const run = await runChildTurn({ change: 'none' })

    expect(run.calls.some((call) => call.changed)).toBe(false)
    expect(await syncedOf(run.rig)).toEqual({})
  }, 30_000)
})
