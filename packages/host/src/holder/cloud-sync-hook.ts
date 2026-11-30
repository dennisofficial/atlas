import type { RegisteredHook } from '@dltech/atlas-agent'
import {
  CLOUD_SYNC_KEY_PREFIX,
  CLOUD_SYNC_KIND,
  EStage,
  cloudSyncFactsOf,
  cloudSyncedOf,
  type BeforeTurn,
  type CloudSynced,
} from '@dltech/atlas-core'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import type { SessionRecord } from './record/record-adapter'

export const cloudSyncHook = (args: {
  record: Pick<SessionRecord, 'eventCache'>
  syncCloud: (args: {
    recorded: CloudSynced
    podReady: boolean
  }) => Promise<CloudSynced | undefined>
  append: (drafts: ReturnType<typeof cloudSyncFactsOf>) => Promise<void>
  podReady(): boolean
  log?: LogPort | undefined
}): RegisteredHook<BeforeTurn> => ({
  name: 'cloud-sync',
  order: { stage: EStage.Guard, nudge: 1 },
  awaited: true,
  run: async () => {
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
    return {}
  },
})
