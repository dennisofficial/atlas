import type { PluginViewFold, RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { LeaseOps } from './lease-ops'
import { liveViewIn, type LiveView } from './live-view'
import type { ControlTx } from './port'
import { currentViewIn } from './session-view-read'

export type SessionLiveness = {
  tx: ControlTx
  leases: LeaseOps
  sessionId: string
  now: string
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}

export const mainThreadLiveViewIn = async (
  params: SessionLiveness,
): Promise<LiveView | undefined> => {
  const { tx, sessionId, eventSchema } = params
  const session = await tx.readSession({ sessionId })
  if (session === undefined) return undefined
  const threadId = session.mainThreadId
  const state = await currentViewIn({
    tx,
    sessionId,
    threadId,
    eventSchema,
    pluginViews: params.pluginViews,
  })
  return liveViewIn({
    tx,
    leases: params.leases,
    sessionId,
    threadId,
    state,
    now: params.now,
    eventSchema,
  })
}
