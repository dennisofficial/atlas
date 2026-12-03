import type { ControlPlane } from '@dltech/atlas-control'
import { ESubscriptionActor, ESubscriptionEnd } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'

const sessionOfThreadOf = async (args: {
  db: Db
  threadId: string
}): Promise<{ sessionId: string }> => {
  const main = await args.db.orm.public.Session.where({ mainThreadId: args.threadId })
    .select('id')
    .first()
  if (main !== null) return { sessionId: main.id }
  const thread = await args.db.orm.public.Thread.where({ id: args.threadId })
    .select('sessionId')
    .first()
  if (thread === null) throw new Error(`unknown thread ${args.threadId}`)
  return { sessionId: thread.sessionId }
}

export const localSubscriptionsOf = (args: {
  db: Db
  plane: ControlPlane
}): PodControlClient['subscriptions'] => ({
  list: async ({ threadId }) => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    return await args.plane.listSubscriptions({ sessionId: session.sessionId, threadId })
  },
  subscribe: async ({ threadId, ...input }) => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    return await args.plane.subscribe({
      sessionId: session.sessionId,
      threadId,
      ...input,
      by: ESubscriptionActor.Agent,
    })
  },
  unsubscribe: async ({ threadId, subscriptionId }) => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    return await args.plane.unsubscribe({
      sessionId: session.sessionId,
      subscriptionId,
      by: ESubscriptionActor.Agent,
      reason: ESubscriptionEnd.Unsubscribed,
    })
  },
  end: async ({ threadId, subscriptionId, reason, by }) => {
    const session = await sessionOfThreadOf({ db: args.db, threadId })
    return await args.plane.unsubscribe({
      sessionId: session.sessionId,
      subscriptionId,
      by,
      reason,
    })
  },
})
