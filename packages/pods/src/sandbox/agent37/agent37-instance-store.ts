import { controlTxOf } from '@dltech/atlas-control/postgres'
import { and, or } from '@dltech/atlas-db'
import type { Db, Tx } from '@dltech/atlas-db'

import type { Agent37InstanceIds } from './agent37-instances'

// A session's pod identity is COALESCE(podSessionId, id) (packages/control/src/postgres/
// postgres-peers.ts): podSessionId stays null until the pod reports one, so looking the row up by
// podSessionId alone finds nothing and every wake would create another instance.
const rowOf = async (db: Db, podSessionId: string) => {
  const byId = await db.orm.public.Session.first({ id: podSessionId })
  if (byId !== null && byId.podSessionId === null) return byId
  return db.orm.public.Session.first({ podSessionId })
}

// The guard rides on the update itself: a webhook that lands between the row lookup and this
// statement still wins, because the comparison happens inside the write.
const seedStatusIn = async (params: {
  tx: Tx
  sessionId: string
  status: string
  stamped: Date
  reason?: string | undefined
}): Promise<void> => {
  const changed = await params.tx.orm.public.Session.where((session) =>
    and(
      session.id.eq(params.sessionId),
      or(session.sandboxStatusAt.isNull(), session.sandboxStatusAt.lt(params.stamped)),
    ),
  ).updateAndCount({
    sandboxStatus: params.status,
    sandboxStatusAt: params.stamped,
    sandboxStatusReason: params.reason ?? null,
  })
  if (changed === 0) return
  await controlTxOf(params.tx).announce({ sessionId: params.sessionId })
}

export const agent37InstanceIdsOf = (db: Db): Agent37InstanceIds => ({
  find: async ({ podSessionId }) => {
    const row = await rowOf(db, podSessionId)
    return row?.sandboxInstanceId ?? null
  },
  remember: async ({ podSessionId, instanceId }) => {
    const row = await rowOf(db, podSessionId)
    if (row === null) return
    await db.orm.public.Session.where({ id: row.id }).updateAndCount({
      sandboxInstanceId: instanceId,
    })
  },
  forget: async ({ podSessionId }) => {
    const row = await rowOf(db, podSessionId)
    if (row === null) return
    await db.orm.public.Session.where({ id: row.id }).updateAndCount({ sandboxInstanceId: null })
  },
  seedStatus: async ({ podSessionId, status, at, reason }) => {
    const row = await rowOf(db, podSessionId)
    if (row === null) return
    const stamped = new Date(at)
    await db.transaction((tx) => seedStatusIn({ tx, sessionId: row.id, status, stamped, reason }))
  },
})
