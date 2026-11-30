import type { PluginViewFold, RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { ControlSessionDigest, ControlStorePort } from './port'
import {
  EStaleDigestViews,
  type DigestTimings,
  type DigestViewsRead,
  type StaleDigestView,
} from './session-digest-view'
import { ensureSessionViewIn } from './session-view-ops'

type ViewFolding = {
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}

export const catchUpDigestViews = async (
  args: ViewFolding & { store: ControlStorePort; stale: readonly StaleDigestView[] },
): Promise<void> => {
  for (const view of args.stale) {
    await args.store.transact(async (tx) => {
      if ((await tx.lockThread(view.threadId)) === undefined) return
      await ensureSessionViewIn({
        tx,
        sessionId: view.sessionId,
        threadId: view.threadId,
        eventSchema: args.eventSchema,
        pluginViews: args.pluginViews,
      })
    })
  }
}

export const readDigestsWithCatchUp = async (
  args: ViewFolding & {
    store: ControlStorePort
    read: (staleViews: EStaleDigestViews) => Promise<DigestViewsRead>
    timings?: DigestTimings | undefined
  },
): Promise<ControlSessionDigest[]> => {
  const first = await args.read(EStaleDigestViews.Report)
  if (first.stale.length === 0) return first.digests
  const startedAt = performance.now()
  await catchUpDigestViews({ ...args, stale: first.stale })
  const catchUpMs = performance.now() - startedAt
  const second = await args.read(EStaleDigestViews.CatchUpInline)
  if (args.timings !== undefined) {
    args.timings.staleRows = first.stale.length
    args.timings.staleMs = Math.round(catchUpMs + args.timings.staleMs)
  }
  return second.digests
}
