import { messageOf } from '@dltech/atlas-core'
import type {
  ESubscriptionActor,
  ESubscriptionEnd,
  JsonValue,
  SubscribedTarget,
  ThreadId,
} from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL } from '@dltech/atlas-plugin-sdk'
import type {
  ECloudSetting,
  MemoryAddress,
  MemoryEntry,
  MemoryKind,
  MemorySnapshot,
  MemorySummary,
  PodArtifact,
  PodArtifactCommit,
  PodArtifactDataEntry,
  PodArtifactFile,
  PodArtifactPublish,
  PodControl,
  PodMcpControl,
  PodRoutineInput,
  PodRoutineFolder,
  PodRoutines,
  PodSubscriptionLease,
  PodSubscriptions,
} from '@dltech/atlas-plugin-sdk'
import { podArtifactsOf } from './pod-artifacts'
import { podBacklogOf, type PodBacklogClient } from './pod-backlog'
import { podFactoryOf, type PodFactoryClient } from './pod-factory'
import { podRoutineKpisOf, type PodRoutineKpisClient } from './pod-routine-kpis'
import type { HostStepPort } from './record/host-step'
import { stepKeyOf } from './step-key'
import type {
  Routine,
  RoutineRemoveOutput,
  RoutineRunOutput,
  RoutineUpdateInput,
  SessionSubscription,
} from '@dltech/atlas-protocol'

type Called = { threadId: string; signal?: AbortSignal | undefined; stepKey?: string | undefined }

export type PodControlClient = {
  exposePort(args: {
    threadId: string
    port: number
    signal?: AbortSignal | undefined
  }): Promise<{ url: string; tunnelToken: string }>
  gateway: {
    apiKey(args: Called): Promise<string | undefined>
    imageModel(args: Called): Promise<string | undefined>
  }
  settingsVersions(args: Called): Promise<Readonly<Record<ECloudSetting, string>>>
  memory: {
    list(args: Called): Promise<MemorySnapshot>
    read(args: Called & MemoryAddress): Promise<MemoryEntry | null>
    write(
      args: Called & MemoryAddress & { description: string; type: MemoryKind; body: string },
    ): Promise<MemorySummary>
    edit(
      args: Called & MemoryAddress & { old: string; new: string; revision: number },
    ): Promise<MemorySummary>
    remove(args: Called & MemoryAddress): Promise<boolean>
  }
  subscriptions: {
    list(args: Called): Promise<readonly SessionSubscription[]>
    subscribe(
      args: Called & {
        provider: string
        target: JsonValue
        label: string
        events?: readonly string[] | undefined
        lease: PodSubscriptionLease
      },
    ): Promise<{
      subscription: SessionSubscription
      existed: boolean
      updated: boolean
      target?: SubscribedTarget | undefined
    }>
    unsubscribe(args: Called & { subscriptionId: string }): Promise<{ ended: boolean }>
    end(
      args: Called & {
        subscriptionId: string
        reason: ESubscriptionEnd
        by: ESubscriptionActor
      },
    ): Promise<{ ended: boolean }>
  }
  routines: {
    list(args: Called): Promise<readonly Routine[]>
    get(args: Called & { routineId: string }): Promise<Routine>
    create(args: Called & PodRoutineInput): Promise<Routine>
    update(args: Called & RoutineUpdateInput): Promise<Routine>
    remove(args: Called & { routineId: string }): Promise<RoutineRemoveOutput>
    run(args: Called & { routineId: string }): Promise<RoutineRunOutput>
    folder(args: Called & { routineId: string }): Promise<PodRoutineFolder>
    kpis: PodRoutineKpisClient
    factory: PodFactoryClient
  }
  backlog: PodBacklogClient
  artifacts: {
    list(args: Called): Promise<readonly PodArtifact[]>
    create(args: Called & { name: string }): Promise<PodArtifact>
    beginPublish(
      args: Called & {
        name: string
        files: readonly PodArtifactFile[]
      },
    ): Promise<PodArtifactPublish>
    commitPublish(args: Called & { commit: PodArtifactCommit }): Promise<PodArtifact>
    source(args: Called & { name: string }): Promise<readonly { path: string; url: string }[]>
    delete(args: Called & { name: string }): Promise<PodArtifact>
    data: {
      list(
        args: Called & {
          name: string
          prefix?: string | undefined
        },
      ): Promise<readonly PodArtifactDataEntry[]>
      get(
        args: Called & {
          name: string
          key: string
        },
      ): Promise<(PodArtifactDataEntry & { value: JsonValue }) | null>
      set(
        args: Called & {
          name: string
          key: string
          value: JsonValue
        },
      ): Promise<PodArtifactDataEntry>
      delete(args: Called & { name: string; key: string }): Promise<boolean>
    }
  }
}

const unreachable = (): Error => new Error('this session cannot reach the control plane')

const routinesOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  step: HostStepPort | undefined
}): PodRoutines => ({
  list: async () => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.list({ threadId: args.threadId })
  },
  get: async ({ routineId }) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.get({ threadId: args.threadId, routineId })
  },
  create: async (input) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.create({
      threadId: args.threadId,
      ...(await stepKeyOf({ step: args.step, op: 'routines.create', input })),
      ...input,
    })
  },
  update: async (input) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.update({
      threadId: args.threadId,
      ...(await stepKeyOf({ step: args.step, op: 'routines.update', input })),
      ...input,
    })
  },
  remove: async ({ routineId }) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.remove({
      threadId: args.threadId,
      ...(await stepKeyOf({ step: args.step, op: 'routines.remove', input: { routineId } })),
      routineId,
    })
  },
  run: async ({ routineId }) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.run({
      threadId: args.threadId,
      ...(await stepKeyOf({ step: args.step, op: 'routines.run', input: { routineId } })),
      routineId,
    })
  },
  folder: async ({ routineId }) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.routines.folder({ threadId: args.threadId, routineId })
  },
  kpis: podRoutineKpisOf(args),
  factory: podFactoryOf(args),
})

const subscriptionsOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
}): PodSubscriptions => ({
  list: async () => {
    if (args.client === undefined) throw unreachable()
    return await args.client.subscriptions.list({ threadId: args.threadId })
  },
  subscribe: async (input) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.subscriptions.subscribe({ threadId: args.threadId, ...input })
  },
  unsubscribe: async ({ subscriptionId }) => {
    if (args.client === undefined) throw unreachable()
    return await args.client.subscriptions.unsubscribe({ threadId: args.threadId, subscriptionId })
  },
})

export const podControlOf = (args: {
  client: PodControlClient | undefined
  threadId: ThreadId
  mcp?: PodMcpControl | undefined
  step?: HostStepPort | undefined
}): PodControl => ({
  exposePort: async ({ port }) => {
    if (args.client === undefined) throw unreachable()
    try {
      return await args.client.exposePort({ threadId: args.threadId, port })
    } catch (failure) {
      throw new Error(`could not expose port ${port}: ${messageOf(failure)}`)
    }
  },
  settingsVersions: async () => {
    if (args.client === undefined) throw unreachable()
    return await args.client.settingsVersions({ threadId: args.threadId })
  },
  mcp: args.mcp ?? EMPTY_MCP_CONTROL,
  routines: routinesOf({ client: args.client, threadId: args.threadId, step: args.step }),
  artifacts: podArtifactsOf({ client: args.client, threadId: args.threadId, step: args.step }),
  backlog: podBacklogOf({ client: args.client, threadId: args.threadId, step: args.step }),
  subscriptions: subscriptionsOf({ client: args.client, threadId: args.threadId }),
  gateway: {
    apiKey: async () => {
      if (args.client === undefined) throw unreachable()
      return await args.client.gateway.apiKey({ threadId: args.threadId })
    },
    imageModel: async () => {
      if (args.client === undefined) throw unreachable()
      return await args.client.gateway.imageModel({ threadId: args.threadId })
    },
  },
  memory: {
    list: async () => {
      if (args.client === undefined) throw unreachable()
      return await args.client.memory.list({ threadId: args.threadId })
    },
    read: async (address) => {
      if (args.client === undefined) throw unreachable()
      return await args.client.memory.read({ threadId: args.threadId, ...address })
    },
    write: async (write) => {
      if (args.client === undefined) throw unreachable()
      return await args.client.memory.write({ threadId: args.threadId, ...write })
    },
    edit: async (edit) => {
      if (args.client === undefined) throw unreachable()
      return await args.client.memory.edit({
        threadId: args.threadId,
        ...(await stepKeyOf({ step: args.step, op: 'memory.edit', input: edit })),
        ...edit,
      })
    },
    delete: async (address) => {
      if (args.client === undefined) throw unreachable()
      return await args.client.memory.remove({ threadId: args.threadId, ...address })
    },
  },
})
