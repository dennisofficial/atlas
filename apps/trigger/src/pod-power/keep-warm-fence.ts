import { controlTxOf } from '@dltech/atlas-control/postgres'
import type { Lease } from '@dltech/atlas-core'
import type { Db, Tx } from '@dltech/atlas-db'
import {
  keepWarmFenceHolds,
  type Agent37Client,
  type KeepWarmFenceNow,
  type KeepWarmLease,
  type KeepWarmTarget,
} from '@dltech/atlas-pods'

const FENCE_BUDGET_MS = 20_000
const FENCE_GAVE_UP_SQL_STATES = new Set(['55P03', '57014'])

const msOf = (iso: string | null | undefined): number | null =>
  iso === null || iso === undefined ? null : Date.parse(iso)

export const keepWarmLeaseOf = (lease: Lease): KeepWarmLease => ({
  epoch: lease.epoch,
  holderHostId: lease.holderHostId,
  wantsHolder: lease.wantsHolder,
  holdUntilMs: msOf(lease.holdUntil),
  retryAfterMs: msOf(lease.retryAfter),
})

const pauseFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const boundFenceWaitsIn = async (tx: Tx) => {
  await tx.execute(tx.raw.sql`SET LOCAL lock_timeout = '5s'`.affectedCount().build())
  await tx.execute(tx.raw.sql`SET LOCAL statement_timeout = '30s'`.affectedCount().build())
}

const fenceNowIn = async (args: {
  tx: Tx
  sessionIds: readonly string[]
}): Promise<ReadonlyMap<string, KeepWarmFenceNow>> => {
  const control = controlTxOf(args.tx)
  const nextInboxIds = new Map<string, number>()
  for (const sessionId of args.sessionIds) {
    if ((await control.lockSession(sessionId)) === undefined) continue
    const row = await args.tx.orm.public.Session.where({ id: sessionId })
      .select('nextInboxId')
      .first()
    if (row !== null) nextInboxIds.set(sessionId, row.nextInboxId)
  }
  const current = new Map<string, KeepWarmFenceNow>()
  for (const sessionId of args.sessionIds) {
    const lease = await control.lockLease(sessionId)
    const nextInboxId = nextInboxIds.get(sessionId)
    if (nextInboxId === undefined) continue
    current.set(sessionId, {
      nextInboxId,
      lease: lease === undefined ? null : keepWarmLeaseOf(lease),
    })
  }
  return current
}

const fenceGaveUp = (failure: unknown): boolean =>
  typeof failure === 'object' &&
  failure !== null &&
  FENCE_GAVE_UP_SQL_STATES.has(String(Reflect.get(failure, 'sqlState')))

export const sleepUnderFence = async (args: {
  db: Db
  client: Agent37Client
  target: KeepWarmTarget
  log: (line: string) => void
  fenceBudgetMs?: number
}): Promise<boolean> => {
  const deadline = Date.now() + (args.fenceBudgetMs ?? FENCE_BUDGET_MS)
  const remainingMs = () => Math.max(0, deadline - Date.now())
  try {
    const issued = await args.db.transaction(async (tx) => {
      await boundFenceWaitsIn(tx)
      const sessionIds = [...args.target.fence.keys()].sort()
      const current = await fenceNowIn({ tx, sessionIds })
      if (!keepWarmFenceHolds({ planned: args.target.fence, current, nowMs: Date.now() })) {
        return null
      }
      const instance = await args.client.get({
        id: args.target.instanceId,
        retryUntil: AbortSignal.timeout(remainingMs()),
      })
      if (instance.status !== 'running') return null
      const sleeping = args.client.sleep({ id: args.target.instanceId })
      await Promise.race([sleeping, pauseFor(remainingMs())])
      return { sleeping }
    })
    if (issued === null) return false
    await issued.sleeping
    return true
  } catch (failure) {
    if (!fenceGaveUp(failure)) throw failure
    args.log(`keep-warm ${args.target.instanceId}: the fence timed out on a lock, left awake`)
    return false
  }
}
