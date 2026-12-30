import type { AfterToolHook, RegisteredHook } from '@dltech/atlas-agent'
import {
  CLOUD_SYNC_KEY_PREFIX,
  CLOUD_SYNC_KIND,
  EStage,
  cloudSettingsChangedOf,
  cloudSyncFactsOf,
  cloudSyncNeededBy,
  cloudSyncedOf,
  enteredWorktreeOf,
  type BeforeTurn,
  type CloudSynced,
  type ToolDefinition,
} from '@dltech/atlas-core'
import {
  ECloudSyncPhase,
  ESpan,
  logFieldsOf,
  spanWith,
  type LogPort,
  type TracePort,
} from '@dltech/atlas-observability'

import type { WorkspaceGate } from '../calls/workspace-gate'
import type { SessionRecord } from './record/record-adapter'
import { untilAborted } from './until-aborted'

export type CloudSyncHooks = {
  beforeTurn: RegisteredHook<BeforeTurn>
  afterTool(find: (name: string) => ToolDefinition | undefined): readonly AfterToolHook[]
}

type CloudSyncPusherArgs = {
  record: Pick<SessionRecord, 'eventCache'>
  syncCloud?:
    | ((args: { recorded: CloudSynced; podReady: boolean }) => Promise<CloudSynced | undefined>)
    | undefined
  mountCheckout?: ((args: { directory: string }) => Promise<void>) | undefined
  mountedCheckouts?: Set<string> | undefined
  append: (drafts: ReturnType<typeof cloudSyncFactsOf>) => Promise<void>
  podReady(): boolean
  gate?: WorkspaceGate | undefined
  log?: LogPort | undefined
  trace?: TracePort | undefined
}

const pushWhenPrepared = (args: { gate: WorkspaceGate; push: () => Promise<void> }): void => {
  void args.gate.result.then(
    (outcome) => (outcome.ok ? args.push() : undefined),
    () => undefined,
  )
}

type SyncedRecord = CloudSyncPusherArgs['record']

type PushQueue = { pushing: Promise<void>; inFlight: number }

const queues = new WeakMap<SyncedRecord, PushQueue>()

const queueOf = (record: SyncedRecord): PushQueue => {
  const existing = queues.get(record)
  if (existing !== undefined) return existing
  const created: PushQueue = { pushing: Promise.resolve(), inFlight: 0 }
  queues.set(record, created)
  return created
}

const cloudSyncPusherOf = (args: CloudSyncPusherArgs): (() => Promise<void>) => {
  const queue = queueOf(args.record)
  const behind = (previous: Promise<void>): Promise<void> =>
    queue.inFlight === 0
      ? previous
      : spanWith(args.trace, {
          name: ESpan.CloudSync,
          fields: { phase: ECloudSyncPhase.Queue },
          run: () => previous,
        })
  const push = async (): Promise<void> => {
    if (args.syncCloud === undefined) return
    try {
      const facts = args.record.eventCache().bookkeeping().factsWithPrefix(CLOUD_SYNC_KEY_PREFIX)
      const changed = await args.syncCloud({
        recorded: cloudSyncedOf(facts.filter((fact) => fact.kind === CLOUD_SYNC_KIND)),
        podReady: args.podReady(),
      })
      await args.append(cloudSyncFactsOf(changed))
    } catch (error) {
      args.log?.error({
        source: 'holder.cloud-sync',
        message: 'pushing changed Cloud files to the sandbox failed; the next turn tries again',
        ...logFieldsOf({ error }),
      })
    }
  }
  return () => {
    const next = behind(queue.pushing).then(push)
    queue.inFlight += 1
    queue.pushing = next.finally(() => {
      queue.inFlight -= 1
    })
    return queue.pushing
  }
}

const worktreeDirectoryOf = (output: unknown): string | undefined => {
  const entered = enteredWorktreeOf(output)
  if (entered !== undefined) return entered.path
  if (typeof output !== 'object' || output === null) return undefined
  const worktree = (output as { worktree?: unknown }).worktree
  if (typeof worktree !== 'object' || worktree === null) return undefined
  const path = (worktree as { path?: unknown }).path
  return typeof path === 'string' && path.length > 0 ? path : undefined
}

const checkoutMountHookOf = (args: {
  mountCheckout: (args: { directory: string }) => Promise<void>
  mountedCheckouts: Set<string> | undefined
  log: LogPort | undefined
}): AfterToolHook => ({
  name: 'cloud-files-checkout',
  order: { stage: EStage.Guard, nudge: 2 },
  awaited: true,
  run: async ({ result, signal }) => {
    const directory = worktreeDirectoryOf(result.ok ? result.output : undefined)
    if (directory === undefined) return {}
    if (args.mountedCheckouts?.delete(directory) === true) return {}
    const work = args.mountCheckout({ directory }).catch((error: unknown) => {
      args.log?.warn({
        source: 'holder.cloud-sync',
        message: `writing the Cloud files into ${directory} failed`,
        ...logFieldsOf({ error }),
      })
    })
    await untilAborted({ work, signal })
    return {}
  },
})

export const cloudSyncHooksOf = (args: CloudSyncPusherArgs): CloudSyncHooks => {
  const push = cloudSyncPusherOf(args)
  return {
    beforeTurn: {
      name: 'cloud-sync',
      order: { stage: EStage.Guard, nudge: 1 },
      awaited: true,
      run: async () => {
        const { gate } = args
        if (gate !== undefined && gate.settled === 'pending') {
          pushWhenPrepared({ gate, push })
          return {}
        }
        await push()
        return {}
      },
    },
    afterTool: (find) => [
      {
        name: 'cloud-sync-edited',
        order: { stage: EStage.Guard, nudge: 1 },
        awaited: true,
        run: async ({ call, result, signal }) => {
          const changed = cloudSettingsChangedOf({
            tool: find(call.name),
            input: call.input,
            result,
          })
          if (!cloudSyncNeededBy(changed)) return {}
          await untilAborted({ work: push(), signal })
          return {}
        },
      },
      ...(args.mountCheckout === undefined
        ? []
        : [
            checkoutMountHookOf({
              mountCheckout: args.mountCheckout,
              mountedCheckouts: args.mountedCheckouts,
              log: args.log,
            }),
          ]),
    ],
  }
}
