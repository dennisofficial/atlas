import { composeCommands } from '@dltech/atlas-commands'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  createRecordEventSchema,
  EToolEffect,
  sessionStatusOf,
  ToolDefinition,
  type ESessionStatus,
  type ModelPort,
  type RecordEvent,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  composePlugins,
  definePlugin,
  type PluginPodContext,
  type PodCrew,
} from '@dltech/atlas-plugin-sdk'
import { shellsClient } from '@dltech/atlas-plugin-shells/client'
import { shellsControl } from '@dltech/atlas-plugin-shells/control'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { shellsPod } from '@dltech/atlas-plugin-shells/pod'
import { createInMemoryDaemon, type InMemoryDaemon } from '@dltech/atlas-protocol/testing'
import { ECallFailure, ECallStatus } from '@dltech/atlas-protocol'
import { z } from 'zod'

import { DRAIN_IN_FLIGHT_CAP_MS, DRAIN_STREAM_ABORT_CAP_MS } from '../../drain-cap'
import {
  flushUntil,
  makeRig,
  SANDBOX,
  SECRET,
  seedSession,
  THREAD_ID,
  type HolderRig,
} from '../../__tests__/holder-rig'

export const CHILD_BRIEF = 'SHELL-WAIT-BRIEF start the long job'
export const CHILD_WAITING = 'SHELL-WAIT started the job, waiting for it'
export const CHILD_FINAL = 'SHELL-WAIT the job finished, here is the full answer'
export const SHELL_COMMAND = 'sleep 30'

const SPAWN_PROBE = 'shell_wait_spawn_probe'
const SERVICE_PROBE = 'shell_wait_service_probe'

export type ProbeState = { crew: PodCrew | undefined; agentId: string | undefined }

class SpawnProbe extends ToolDefinition {
  readonly name = SPAWN_PROBE
  readonly description = 'spawn a sub-agent through the crew port'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  constructor(
    private readonly ctx: PluginPodContext,
    private readonly state: ProbeState,
  ) {
    super()
  }

  async invoke(): Promise<ToolOutcome> {
    const snapshot = await this.ctx.crew.spawn({
      agentType: 'general-purpose',
      intent: 'waiter',
      prompt: CHILD_BRIEF,
    })
    this.state.crew = this.ctx.crew
    this.state.agentId = snapshot.agentId
    return { ok: true, output: { agentId: snapshot.agentId }, modelText: 'spawned' }
  }
}

class ServiceProbe extends ToolDefinition {
  readonly name = SERVICE_PROBE
  readonly description = 'record a service start the way the services plugin does'
  readonly effect = EToolEffect.Write
  readonly inputSchema = z.object({})

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  async invoke(): Promise<ToolOutcome> {
    await this.ctx.append([{ type: 'service-started', serviceId: 'svc-1', command: 'bun dev' }])
    return { ok: true, output: {}, modelText: 'service started' }
  }
}

const probePlugin = (state: ProbeState) =>
  definePlugin({
    name: 'shell-wait-probe',
    events: [],
    views: [],
    commands: [],
    pod: {
      childDeny: [SPAWN_PROBE],
      tools: (ctx) => [new SpawnProbe(ctx, state), new ServiceProbe(ctx)],
      prompts: [],
    },
    control: { hooks: [], commands: new Map() },
    client: { hooks: [] },
    transport: 'none',
  })

const shellsPlugin = definePlugin({
  name: 'shells',
  ...shellsCoreSlots,
  pod: shellsPod,
  control: shellsControl,
  client: shellsClient,
  transport: 'stream',
})

export const backgroundShellStep = (callId: string): ScriptedModelStep => ({
  calls: [
    {
      callId,
      name: 'bash',
      input: { command: SHELL_COMMAND, description: 'long job', background: true },
    },
  ],
})

export const serviceStep: ScriptedModelStep = {
  calls: [{ callId: 'svc', name: SERVICE_PROBE, input: {} }],
}

export const spawnStep: ScriptedModelStep = {
  calls: [{ callId: 'spawn', name: SPAWN_PROBE, input: {} }],
}

const splitModel = (args: {
  parent: readonly ScriptedModelStep[]
  child: readonly ScriptedModelStep[]
}): ModelPort => {
  const parent = new ScriptedModel(args.parent)
  const child = new ScriptedModel(args.child)
  return {
    identity: parent.identity,
    step: async ({ assembled, tools, signal, onChunk }) => {
      const step = { assembled, tools, signal, ...(onChunk === undefined ? {} : { onChunk }) }
      return JSON.stringify(assembled).includes(CHILD_BRIEF) ? child.step(step) : parent.step(step)
    },
  }
}

export const waitRigOf = async (args: {
  state: ProbeState
  parent: readonly ScriptedModelStep[]
  child: readonly ScriptedModelStep[]
  takeOver?: { from: HolderRig; daemon?: InMemoryDaemon | undefined } | undefined
}): Promise<HolderRig> => {
  const composed = composePlugins([shellsPlugin, probePlugin(args.state)])
  const model = splitModel({ parent: args.parent, child: args.child })
  const from = args.takeOver?.from
  const store = from?.store ?? new InMemoryControlStore()
  const plane =
    from?.plane ??
    new ControlPlane({
      store,
      eventSchema: createRecordEventSchema({ pluginBodies: composed.eventBodies }),
      pluginViews: composed.views,
    })
  const rig = await makeRig({
    store,
    plane,
    plugins: composed,
    commands: composeCommands(composed.commands),
    podCommands: [composed.pod.commands],
    pluginViews: composed.hostViews,
    model: () => model,
    ...(from === undefined
      ? {}
      : { bus: from.bus, clock: from.clock, daemon: args.takeOver?.daemon ?? from.daemon }),
  })
  if (from === undefined) await seedSession(rig)
  await rig.holder.start()
  return rig
}

export const freshDaemon = (): Promise<InMemoryDaemon> =>
  createInMemoryDaemon({ version: 'test', sandboxName: SANDBOX, secret: SECRET })

export const eventsIn = async (args: {
  rig: HolderRig
  threadId: string
}): Promise<RecordEvent[]> =>
  (
    await args.rig.plane.readEvents({
      threadId: args.threadId as typeof THREAD_ID,
      afterSeq: 0,
      limit: 1000,
      visible: false,
    })
  ).events

export const parentEvents = (rig: HolderRig): Promise<RecordEvent[]> =>
  eventsIn({ rig, threadId: THREAD_ID })

export const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

export const said = (events: readonly RecordEvent[], text: string): boolean =>
  ofType(events, 'assistant-said').some((event) => JSON.stringify(event.parts).includes(text))

export const until = async (args: {
  rig: HolderRig
  check: () => Promise<boolean>
}): Promise<boolean> =>
  flushUntil({ check: args.check, attempts: 400, clock: args.rig.clock, advanceMs: 2_000 })

export const settleFor = async (rig: HolderRig): Promise<void> => {
  for (let round = 0; round < 10; round += 1) await rig.flush()
}

export const parentStatusOf = (events: readonly RecordEvent[]): ESessionStatus =>
  sessionStatusOf({ events, live: false, queuedSince: null, now: new Date().toISOString() }).state

const lastRuntime = (rig: HolderRig) => {
  const runtime = rig.runtimes.at(-1)
  if (runtime === undefined) throw new Error('the rig never built a runtime')
  return runtime
}

export const killOnDaemon = async (args: { rig: HolderRig; shellId: string }): Promise<void> => {
  await lastRuntime(args.rig).remoteCalls.invoke({
    key: `test-kill-${args.shellId}`,
    op: { op: 'shells.kill', shellId: args.shellId },
  })
}

export const slowKillsOnPod = (args: {
  rig: HolderRig
  clock: { setTimeout(handler: () => void, ms: number): unknown }
  delayMs: number
}): (() => void) => {
  const calls = lastRuntime(args.rig).remoteCalls
  const invoke = calls.invoke.bind(calls)
  calls.invoke = async (call) => {
    if (call.op.op === 'shells.kill')
      await new Promise<void>((resolve) => args.clock.setTimeout(resolve, args.delayMs))
    return await invoke(call)
  }
  return () => {
    calls.invoke = invoke
  }
}

export const failKillsOnPod = (rig: HolderRig): (() => void) => {
  const calls = lastRuntime(rig).remoteCalls
  const invoke = calls.invoke.bind(calls)
  calls.invoke = async (call) =>
    call.op.op === 'shells.kill'
      ? {
          status: ECallStatus.Failed,
          op: 'shells.kill',
          error: { code: ECallFailure.Internal, message: 'the link to the pod is down' },
        }
      : await invoke(call)
  return () => {
    calls.invoke = invoke
  }
}

export const watchDaemonEndings = (rig: HolderRig): Map<string, string> => {
  const endings = new Map<string, string>()
  lastRuntime(rig).remoteCalls.onEvent((frame) => {
    if (frame.event.type === 'shells.ended')
      endings.set(frame.event.shellId, frame.event.info.status)
  })
  return endings
}

export const drainPastCap = async (rig: HolderRig): Promise<void> => {
  const draining = rig.holder.drain()
  await rig.flush()
  rig.clock.advance(DRAIN_IN_FLIGHT_CAP_MS)
  await rig.flush()
  rig.clock.advance(DRAIN_STREAM_ABORT_CAP_MS)
  await draining
}
