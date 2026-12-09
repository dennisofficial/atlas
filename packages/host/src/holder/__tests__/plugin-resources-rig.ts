import '@dltech/atlas-plugin-sdk/testing'

import {
  RESOURCES_VIEW,
  toEventId,
  toRunId,
  toThreadId,
  type RecordEvent,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import type { TracePort } from '@dltech/atlas-observability'
import {
  ECloudSetting,
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_POD_RESOURCES,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  type PluginPodContext,
  type PodResource,
  EMPTY_MESSAGES,
  hostViewsOf,
} from '@dltech/atlas-plugin-sdk'
import { podControlStub, podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { ECallFailure, ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import { z } from 'zod'

import {
  pluginResourcesClosedHook,
  pluginResourcesFollowHook,
  pluginResourcesHook,
} from '../plugin-resources'
import { ResourceSync } from '../plugin-resource-sync'

export const THREAD = toThreadId('t1')
export const DIRECTORY = '/work'

type DaemonEventFrame = Parameters<Parameters<PluginPodContext['onDaemonEvent']>[0]>[0]

export const versionsAt = (version: string): Record<ECloudSetting, string> => ({
  [ECloudSetting.McpServers]: version,
  [ECloudSetting.Skills]: version,
  [ECloudSetting.PersonalInstructions]: version,
  [ECloudSetting.Files]: version,
  [ECloudSetting.Signing]: version,
})

export type Daemon = {
  readonly seqs: Map<string, number>
  instance(): string
  readVersions(): Promise<Record<ECloudSetting, string>>
  versionReads(): number
  statusFailure(): Error | undefined
  setInstance(instance: string): void
  setVersions(versions: Record<ECloudSetting, string>): void
  failVersions(failure: Error | undefined): void
  failStatus(failure: Error | undefined): void
}

export const daemonOf = (): Daemon => {
  const seqs = new Map<string, number>()
  let instance = 'instance-1'
  let versions = versionsAt('v1')
  let failure: Error | undefined
  let statusFailure: Error | undefined
  let reads = 0
  return {
    seqs,
    instance: () => instance,
    readVersions: async () => {
      reads += 1
      if (failure !== undefined) throw failure
      return versions
    },
    versionReads: () => reads,
    statusFailure: () => statusFailure,
    setInstance: (next) => {
      instance = next
      seqs.clear()
    },
    setVersions: (next) => {
      versions = next
    },
    failVersions: (next) => {
      failure = next
    },
    failStatus: (next) => {
      statusFailure = next
    },
  }
}

export type Rig = {
  ctx: PluginPodContext
  events: RecordEvent[]
  calls: CallOp[]
  logs: string[]
  daemon: Daemon
  sync: ResourceSync
  start(): void
  run(directory?: string): Promise<void>
  moved(directory: string): Promise<void>
  closed(): Promise<void>
  changed(watchId: string): void
  reconnect(restart: boolean): void
  setPodReady(ready: boolean): void
  settled(): Promise<void>
}

const stamp = (draft: object, seq: number): RecordEvent =>
  ({
    ...draft,
    id: toEventId(`t:${seq}`),
    seq,
    threadId: THREAD,
    runId: toRunId('r'),
    depth: 0,
    at: '2026-11-20T12:00:00.000Z',
    epoch: 1,
    prevHash: 'a'.repeat(64),
  }) as RecordEvent

export const snapshotEventOf = (args: {
  resource: string
  fingerprint: string
  value: unknown
}): RecordEvent => stamp({ type: 'resource-loaded', ...args }, 1)

const sharedOf = (args: {
  views: ReturnType<typeof hostViewsOf>
  events: () => readonly RecordEvent[]
}): (() => ResourcesViewState) => {
  const log = podLogOf(args)
  return () => log.view<ResourcesViewState>(RESOURCES_VIEW)
}

export const rig = (args: {
  resources: readonly PodResource<unknown>[]
  daemon?: Daemon | undefined
  shared?: (() => readonly RecordEvent[]) | undefined
  trace?: TracePort | undefined
  podReady?: boolean | undefined
  beforeCall?: ((op: CallOp) => Promise<void>) | undefined
  beforeAppend?: ((drafts: Parameters<PluginPodContext['append']>[0]) => Promise<void>) | undefined
  beforeVersions?: (() => Promise<void>) | undefined
  awaitBoundMs?: number | undefined
}): Rig => {
  const daemon = args.daemon ?? daemonOf()
  const views = hostViewsOf({ hostViews: [], resources: args.resources })
  const events: RecordEvent[] = []
  const calls: CallOp[] = []
  const logs: string[] = []
  const daemonListeners = new Set<(frame: DaemonEventFrame) => void>()
  const readyListeners = new Set<(hello: { restart: boolean }) => void>()
  let directory = DIRECTORY
  let ready = args.podReady ?? true

  const ctx: PluginPodContext = {
    sessionId: 'session-1',
    control: {
      ...podControlStub,
      settingsVersions: async () => {
        await args.beforeVersions?.()
        return daemon.readVersions()
      },
    },
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    resources: EMPTY_POD_RESOURCES,
    ...podLogOf({ views, events: () => events }),
    append: async (drafts) => {
      await args.beforeAppend?.(drafts)
      for (const draft of drafts) events.push(stamp(draft, events.length + 1))
    },
    notify: async () => undefined,
    live: () => undefined,
    onDaemonEvent: (listener) => {
      daemonListeners.add(listener)
      return () => {
        daemonListeners.delete(listener)
      }
    },
    log: (message) => logs.push(message),
    call: async (op) => {
      await args.beforeCall?.(op)
      calls.push(op)
      if (op.op === 'watch.status') {
        const failure = daemon.statusFailure()
        if (failure !== undefined) throw failure
        return {
          status: ECallStatus.Ok,
          op: 'watch.status',
          value: {
            instance: daemon.instance(),
            watches: op.watchIds.flatMap((watchId) => {
              const seq = daemon.seqs.get(watchId)
              return seq === undefined ? [] : [{ watchId, seq }]
            }),
          },
        } as CallResult
      }
      if (op.op === 'watch.start') {
        if (!daemon.seqs.has(op.watchId)) daemon.seqs.set(op.watchId, 0)
        return { status: ECallStatus.Ok, op: 'watch.start', value: [...op.roots] } as CallResult
      }
      return {
        status: ECallStatus.Failed,
        op: op.op,
        error: { code: ECallFailure.NotFound, message: `no ${op.op}` },
      } as CallResult
    },
  }

  const sync = new ResourceSync({
    ctx,
    resources: args.resources,
    directory: () => directory,
    trace: args.trace,
    shared: args.shared === undefined ? undefined : sharedOf({ views, events: args.shared }),
    podReady: () => ready,
    awaitBoundMs: args.awaitBoundMs,
    reconnect: (listener) => {
      readyListeners.add(listener)
      return () => {
        readyListeners.delete(listener)
      }
    },
  })
  const hook = pluginResourcesHook({ sync })
  const closing = pluginResourcesClosedHook({ sync })
  const following = pluginResourcesFollowHook({ sync })
  return {
    ctx,
    events,
    calls,
    logs,
    daemon,
    sync,
    start: () => sync.start(),
    run: async (next = DIRECTORY) => {
      directory = next
      sync.start()
      await hook.run({ threadId: THREAD, projectDirectory: next })
      await sync.settled()
    },
    moved: async (next) => {
      directory = next
      await following.run({
        assembled: { system: [], messages: [] },
        trace: [],
        signal: new AbortController().signal,
      })
    },
    closed: async () => {
      await closing.run({ threadId: THREAD })
      await sync.settled()
    },
    changed: (watchId) => {
      const frame = {
        kind: 'event' as const,
        event: { type: 'watch.changed' as const, watchId, paths: [`${directory}/.agents/skills`] },
      } as DaemonEventFrame
      for (const listener of daemonListeners) listener(frame)
    },
    reconnect: (restart) => {
      for (const listener of readyListeners) listener({ restart })
    },
    setPodReady: (next) => {
      ready = next
    },
    settled: () => sync.settled(),
  }
}

export const agentsRootOf = (directory: string): string => `${directory}/.agents`

export const stringResource = (args: {
  name: string
  loads: string[]
  value: () => string
  watch?: boolean
  cloud?: readonly ECloudSetting[] | undefined
  background?: boolean | undefined
  awaitsCloudChange?: boolean | undefined
  pending?: Promise<string> | undefined
  announce?: ((value: string) => readonly { type: 'probe-observed'; label: string }[]) | undefined
  stale?: ((value: string) => boolean) | undefined
}): PodResource<string> => ({
  name: args.name,
  schema: z.string(),
  ...(args.cloud === undefined ? {} : { cloud: args.cloud }),
  ...(args.background === undefined ? {} : { background: args.background }),
  ...(args.awaitsCloudChange === undefined ? {} : { awaitsCloudChange: args.awaitsCloudChange }),
  ...(args.announce === undefined ? {} : { announce: args.announce }),
  ...(args.stale === undefined ? {} : { stale: args.stale }),
  ...(args.watch === true
    ? { watch: (directory: string) => ({ roots: [agentsRootOf(directory)] }) }
    : {}),
  load: async () => {
    args.loads.push(args.name)
    return await (args.pending ?? Promise.resolve(args.value()))
  },
})

export const skillsOf = (
  loads: string[],
  overrides: Partial<Parameters<typeof stringResource>[0]> = {},
): PodResource<string> =>
  stringResource({ name: 'skills', loads, value: () => 'one', watch: true, ...overrides })
