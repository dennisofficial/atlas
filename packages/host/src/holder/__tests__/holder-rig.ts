import type { CommandRegistry } from '@dltech/atlas-commands'
import type { ChangeContentStore } from '@dltech/atlas-control'
import {
  foldKeyOf,
  toThreadId,
  type ModelPort,
  type PluginViewFold,
  type PreparedOn,
  type ToolDefinition,
} from '@dltech/atlas-core'
import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  createMemoryHostPresence,
  type MemoryHostPresence,
} from '../../testing/memory-host-presence'
import type { HookChainArgs, NormalizeFailure, SaidUploadsPort } from '@dltech/atlas-agent'
import type { ComposedPlugins, PodCommandFactory } from '@dltech/atlas-plugin-sdk'
import { SequentialIds, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { createInMemoryDaemon, type InMemoryDaemon } from '@dltech/atlas-protocol/testing'

import type { LogPort, TracePort } from '@dltech/atlas-observability'

import type { CommandHandlers, ControlHandlers } from '../command-intake'
import type { PodCallBus } from '../pod-call-port'
import type { PodControlClient } from '../pod-control'
import type { PrepareResult, PrepareStepReporter, SessionRuntime } from '../ports'
import { SessionHolder } from '../session-holder'
import type { SessionHolderArgs } from '../session-holder-args'
import { FakeBus, FakeClock, flushUntil, SANDBOX, SECRET, SESSION, THREAD } from './rig-fakes'
import {
  CONTEXT_DIRECTORY,
  makeRuntimeFactory,
  type RigRuntime,
  type ScriptRef,
} from './rig-runtime'

export { CONTEXT_DIRECTORY, FakeBus, FakeClock, flushUntil, SANDBOX, SECRET, SESSION, THREAD }
const keysByViews = new WeakMap<readonly PluginViewFold[], string>()

let keyWithoutViews: string | undefined

export const foldVersionOfViews = (views: readonly PluginViewFold[] | undefined): string => {
  if (views === undefined || views.length === 0) {
    keyWithoutViews ??= foldKeyOf({ views: [] })
    return keyWithoutViews
  }
  const known = keysByViews.get(views)
  if (known !== undefined) return known
  const key = foldKeyOf({ views })
  keysByViews.set(views, key)
  return key
}

export type { RigRuntime, ScriptRef }

const snapshotRuns = new WeakMap<InMemoryDaemon, { count: number }>()

const snapshotRunsOf = (daemon: InMemoryDaemon): { count: number } => {
  const existing = snapshotRuns.get(daemon)
  if (existing !== undefined) return existing
  const created = { count: 0 }
  snapshotRuns.set(daemon, created)
  return created
}

export const THREAD_ID = toThreadId(THREAD)

export type HolderRig = {
  plane: ControlPlane
  store: InMemoryControlStore
  presence: MemoryHostPresence
  hostId(): number
  bus: FakeBus
  clock: FakeClock
  wakeCount(sessionId: string): number
  ids: SequentialIds
  holder: SessionHolder
  daemon: InMemoryDaemon
  script: ScriptRef
  runtimes: RigRuntime[]
  post(text: string): Promise<{ inboxId: number }>
  postStop(): Promise<{ inboxId: number }>
  wake(): Promise<void>
  flush(): Promise<void>
  runCount(): number
  events(): Promise<
    {
      type: string
      seq: number
      epoch: number
      bootId?: string | null
      instanceId?: string | undefined
      key?: string
      kind?: string
      value?: unknown
    }[]
  >
}

export const makeRig = async (args: {
  script?: readonly ScriptedModelStep[] | undefined
  daemon?: InMemoryDaemon | undefined
  clock?: FakeClock | undefined
  bus?: FakeBus | undefined
  plane?: ControlPlane | undefined
  store?: InMemoryControlStore | undefined
  appendRetryMs?: number | undefined
  drainCapMs?: number | undefined
  sweepMs?: number | undefined
  watchedRepos?: (() => Promise<readonly string[]>) | undefined
  watchedCheckouts?: (() => Promise<readonly string[]>) | undefined
  changes?: { content: ChangeContentStore } | undefined
  runningShells?: (() => Promise<number>) | undefined
  model?: (() => ModelPort) | undefined
  normalizeFailure?: NormalizeFailure | undefined
  hostTools?: readonly ToolDefinition[] | undefined
  terminalStreams?: (() => number) | undefined
  baseBranches?: Readonly<Record<string, string>> | undefined
  reasonOfStartError?: ((error: unknown) => string) | undefined
  uploads?: SaidUploadsPort | undefined
  prepare?: ((onStep?: PrepareStepReporter) => Promise<PrepareResult>) | undefined
  sandboxWake?: SessionRuntime['sandboxWake']
  subscribePrepareOutput?: ((listener: (text: string) => void) => void) | undefined
  subscribeSetup?: Parameters<typeof makeRuntimeFactory>[0]['subscribeSetup']
  connectGate?: Promise<void> | undefined
  runtimeGate?: Promise<void> | undefined
  beforeRuntime?: (() => Promise<void>) | undefined
  stopGate?: Promise<void> | undefined
  beforeRegister?: (() => Promise<void>) | undefined
  isPermanentStartError?: ((error: unknown) => boolean) | undefined
  commands?: CommandRegistry | undefined
  commandHandlers?: CommandHandlers | undefined
  podCommands?: readonly PodCommandFactory[] | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
  controlHandlers?: ControlHandlers | undefined
  control?: PodControlClient | undefined
  mcp?: SessionHolderArgs['mcp']
  log?: LogPort | undefined
  onHostIdChanged?: (() => void) | undefined
  podCallBus?: PodCallBus | undefined
  plugins?: ComposedPlugins | undefined
  hooks?: HookChainArgs | undefined
  rotation?: { autoRotateAtPercent: number } | undefined
  placeContextFiles?: SessionRuntime['placeContextFiles'] | undefined
  syncCloud?: SessionRuntime['syncCloud'] | undefined
  trace?: TracePort | undefined
  onPreparedOn?: ((preparedOn: PreparedOn | undefined) => void) | undefined
  eagerPrepare?: boolean | undefined
}): Promise<HolderRig> => {
  const clock = args.clock ?? new FakeClock()
  const store =
    args.store ??
    new InMemoryControlStore({
      clock: () => new Date(clock.now()).toISOString(),
    })
  const memoryPresence = createMemoryHostPresence({ store })
  let registered: number | undefined
  const presence = {
    ...memoryPresence,
    register: async () => {
      await args.beforeRegister?.()
      registered = await memoryPresence.register()
      return registered
    },
  }
  const plane = args.plane ?? new ControlPlane({ store })
  const bus = args.bus ?? new FakeBus()
  const ids = new SequentialIds()
  const daemon =
    args.daemon ??
    (await createInMemoryDaemon({
      version: 'test',
      sandboxName: SANDBOX,
      secret: SECRET,
    }))
  const script: ScriptRef = { current: args.script ?? [{ text: 'ok' }] }
  const runtimes: RigRuntime[] = []
  const snapshots = snapshotRunsOf(daemon)
  let held: SessionHolder | undefined
  const runtimeFor = makeRuntimeFactory({
    daemon,
    clock,
    script,
    runtimes,
    onCheckpoint: () => {
      snapshots.count += 1
    },
    watchedRepos: args.watchedRepos,
    watchedCheckouts: args.watchedCheckouts,
    runningShells: args.runningShells,
    terminalStreams: args.terminalStreams,
    panelHolds: () => held?.demandOf().panel.countOf(SESSION) ?? 0,
    model: args.model,
    normalizeFailure: args.normalizeFailure,
    hostTools: args.hostTools,
    baseBranches: args.baseBranches,
    uploads: args.uploads,
    prepare: args.prepare,
    sandboxWake: args.sandboxWake,
    subscribePrepareOutput: args.subscribePrepareOutput,
    subscribeSetup: args.subscribeSetup,
    connectGate: args.connectGate,
    runtimeGate: args.runtimeGate,
    beforeRuntime: args.beforeRuntime,
    stopGate: args.stopGate,
    plugins: args.plugins,
    hooks: args.hooks,
    rotation: args.rotation,
    placeContextFiles: args.placeContextFiles,
    syncCloud: args.syncCloud,
    trace: args.trace,
    onPreparedOn: args.onPreparedOn,
    eagerPrepare: args.eagerPrepare,
  })

  const holder = new SessionHolder({
    presence,
    plane,
    bus,
    timers: clock,
    runtimes: runtimeFor,
    ids,
    reasonOfStartError: args.reasonOfStartError,
    ...(args.appendRetryMs === undefined ? {} : { appendRetryMs: args.appendRetryMs }),
    ...(args.drainCapMs === undefined ? {} : { drainCapMs: args.drainCapMs }),
    sweepMs: args.sweepMs ?? 0,
    ...(args.isPermanentStartError === undefined
      ? {}
      : { isPermanentStartError: args.isPermanentStartError }),
    commands: args.commands,
    commandHandlers: args.commandHandlers,
    podCommands: args.podCommands,
    pluginViews: args.pluginViews,
    foldVersion: foldVersionOfViews(args.pluginViews),
    controlHandlers: args.controlHandlers,
    control: args.control,
    mcp: args.mcp,
    changes: args.changes,
    ...(args.log === undefined ? {} : { log: args.log }),
    onHostIdChanged: args.onHostIdChanged,
    ...(args.podCallBus === undefined ? {} : { podCallBus: args.podCallBus }),
  })
  held = holder

  return {
    plane,
    store,
    presence,
    hostId: () => {
      if (registered === undefined) throw new Error('the rig holder has not started')
      return registered
    },
    bus,
    clock,
    wakeCount: (sessionId) => store.wakeCount(sessionId),
    ids,
    holder,
    daemon,
    script,
    runtimes,
    post: (text) =>
      plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: JSON.stringify({ text, via: 'operator' }),
      }),
    postStop: () => plane.post({ sessionId: SESSION, kind: 'stop', payload: '{}' }),
    wake: () => bus.wake(SESSION),
    flush: async () => {
      for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
    },
    runCount: () => daemon.runCount() - snapshots.count,
    events: async () => {
      const out: {
        type: string
        seq: number
        epoch: number
        bootId?: string | null
        instanceId?: string | undefined
        key?: string
        kind?: string
        value?: unknown
      }[] = []
      let afterSeq = 0
      for (;;) {
        const page = await plane.readEvents({
          threadId: THREAD_ID,
          afterSeq,
          limit: 1000,
          visible: false,
        })
        for (const event of page.events) {
          out.push({
            type: event.type,
            seq: event.seq,
            epoch: event.epoch,
            ...(event.type === 'tool-dispatched' ? { bootId: event.bootId ?? null } : {}),
            ...(event.type === 'workspace-prepared' ? { instanceId: event.instanceId } : {}),
            ...(event.type === 'fact-recorded'
              ? { key: event.key, kind: event.kind, value: event.value }
              : {}),
          })
        }
        if (page.next === undefined) return out
        afterSeq = page.next
      }
    },
  }
}

export const seedSession = async (rig: HolderRig): Promise<void> => {
  await rig.plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
}

export const postAndRun = async (rig: HolderRig, text: string): Promise<{ inboxId: number }> => {
  const posted = await rig.post(text)
  await rig.wake()
  await rig.flush()
  return posted
}
