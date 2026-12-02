import type { AfterToolHook, RegisteredHook } from '@dltech/atlas-agent'
import {
  CLOUD_SYNC_KEY_PREFIX,
  CLOUD_SYNC_KIND,
  EStage,
  cloudSettingsChangedOf,
  cloudSyncFactsOf,
  cloudSyncNeededBy,
  cloudSyncedOf,
  type BeforeTurn,
  type CloudSynced,
  type ToolDefinition,
} from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { WorkspaceGate } from '../calls/workspace-gate'
import type { SessionRecord } from './record/record-adapter'
import { untilAborted } from './until-aborted'

export type CloudSyncHooks = {
  beforeTurn: RegisteredHook<BeforeTurn>
  afterTool(find: (name: string) => ToolDefinition | undefined): AfterToolHook
}

type CloudSyncPusherArgs = {
  record: Pick<SessionRecord, 'eventCache'>
  syncCloud: (args: {
    recorded: CloudSynced
    podReady: boolean
  }) => Promise<CloudSynced | undefined>
  append: (drafts: ReturnType<typeof cloudSyncFactsOf>) => Promise<void>
  podReady(): boolean
  gate?: WorkspaceGate | undefined
  log?: LogPort | undefined
}

const pushWhenPrepared = (args: { gate: WorkspaceGate; push: () => Promise<void> }): void => {
  void args.gate.result.then(
    (outcome) => (outcome.ok ? args.push() : undefined),
    () => undefined,
  )
}

const cloudSyncPusherOf = (args: CloudSyncPusherArgs): (() => Promise<void>) => {
  let pushing: Promise<void> = Promise.resolve()
  const push = async (): Promise<void> => {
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
    pushing = pushing.then(push)
    return pushing
  }
}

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
    afterTool: (find) => ({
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
    }),
  }
}
