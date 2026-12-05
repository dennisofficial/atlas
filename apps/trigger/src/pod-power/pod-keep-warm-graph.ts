import { controlTxOf } from '@dltech/atlas-control/postgres'
import type { Lease } from '@dltech/atlas-core'
import { db, or, type Tx } from '@dltech/atlas-db'
import {
  AGENT37_POD_SESSION_KEY,
  jobsControlPlaneOf,
  keepWarmFenceHolds,
  listAllAgent37Instances,
  liveAgent37Client,
  readPodsEnv,
  recordSandboxRunClose,
  waitForAgent37Instance,
  type Agent37Client,
  type Agent37Instance,
  type KeepWarmDeps,
  type KeepWarmFenceNow,
  type KeepWarmInstance,
  type KeepWarmLease,
  type KeepWarmSession,
  type KeepWarmTarget,
} from '@dltech/atlas-pods'
import { DAEMON_PORT } from '@dltech/atlas-protocol'
import { triggerLog } from '../trigger-logger'

const WAKE_BUDGET_MS = 12 * 60_000
const RUNNING_BUDGET_MS = 10 * 60_000
const DAEMON_BUDGET_MS = 3 * 60_000
const DAEMON_POLL_MS = 1000
const FENCE_GAVE_UP_SQL_STATES = new Set(['55P03', '57014'])

export type PodKeepWarmGraph = { deps: KeepWarmDeps }

const pauseFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const msOf = (iso: string | null | undefined): number | null =>
  iso === null || iso === undefined ? null : Date.parse(iso)

const keepWarmInstanceOf = (instance: Agent37Instance): KeepWarmInstance => ({
  id: instance.id,
  status: instance.status,
  sleptAtMs:
    instance.slept_at === null || instance.slept_at === undefined ? null : instance.slept_at * 1000,
  podSessionId: instance.metadata?.[AGENT37_POD_SESSION_KEY],
})

const keepWarmLeaseOf = (lease: Lease): KeepWarmLease => ({
  epoch: lease.epoch,
  holderHostId: lease.holderHostId,
  wantsHolder: lease.wantsHolder,
  holdUntilMs: msOf(lease.holdUntil),
  retryAfterMs: msOf(lease.retryAfter),
})

const readKeepWarmSessions = async (args: {
  podSessionIds: readonly string[]
}): Promise<KeepWarmSession[]> =>
  db.transaction(async (tx) => {
    const wanted = new Set(args.podSessionIds)
    const rows = await tx.orm.public.Session.where((session) =>
      or(session.id.in([...wanted]), session.podSessionId.in([...wanted])),
    )
      .select(
        'id',
        'podSessionId',
        'sandboxInstanceId',
        'nextInboxId',
        'archivedAt',
        'deletedAt',
        'podRetiredAt',
      )
      .all()
    const onPod = rows.filter((row) => wanted.has(row.podSessionId ?? row.id))
    const leases = await controlTxOf(tx).readLeases(onPod.map((row) => row.id))
    const leaseBySession = new Map(leases.map((lease) => [lease.sessionId, lease]))
    return onPod.map((row) => {
      const lease = leaseBySession.get(row.id)
      return {
        sessionId: row.id,
        podSessionId: row.podSessionId ?? row.id,
        sandboxInstanceId: row.sandboxInstanceId,
        live: row.archivedAt === null && row.deletedAt === null && row.podRetiredAt === null,
        nextInboxId: row.nextInboxId,
        lease: lease === undefined ? null : keepWarmLeaseOf(lease),
      }
    })
  })

const daemonAnswers = async (args: { client: Agent37Client; instanceId: string }) => {
  try {
    const answer = await args.client.probe({
      id: args.instanceId,
      port: DAEMON_PORT,
      path: '/version',
    })
    return answer.status === 200
  } catch {
    return false
  }
}

const wakeInstance = async (args: { client: Agent37Client; instanceId: string }) => {
  const signal = AbortSignal.timeout(WAKE_BUDGET_MS)
  await args.client.start({ id: args.instanceId, retryUntil: signal })
  await waitForAgent37Instance({
    client: args.client,
    instanceId: args.instanceId,
    budgetMs: RUNNING_BUDGET_MS,
    signal,
  })
  const deadline = Date.now() + DAEMON_BUDGET_MS
  while (!(await daemonAnswers(args))) {
    signal.throwIfAborted()
    if (Date.now() >= deadline) {
      throw new Error(
        `agent37 instance ${args.instanceId} runs but its daemon did not answer within ${
          DAEMON_BUDGET_MS / 1000
        }s`,
      )
    }
    await pauseFor(DAEMON_POLL_MS)
  }
}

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

const sleepIfIdle = async (args: {
  client: Agent37Client
  target: KeepWarmTarget
  log: (line: string) => void
}): Promise<boolean> => {
  try {
    return await db.transaction(async (tx) => {
      await boundFenceWaitsIn(tx)
      const sessionIds = [...args.target.fence.keys()].sort()
      const current = await fenceNowIn({ tx, sessionIds })
      if (!keepWarmFenceHolds({ planned: args.target.fence, current, nowMs: Date.now() })) {
        return false
      }
      const instance = await args.client.get({ id: args.target.instanceId })
      if (instance.status !== 'running') return false
      await args.client.sleep({ id: args.target.instanceId })
      return true
    })
  } catch (failure) {
    if (!fenceGaveUp(failure)) throw failure
    args.log(`keep-warm ${args.target.instanceId}: the fence timed out on a lock, left awake`)
    return false
  }
}

const settled = async (args: {
  client: Agent37Client
  plane: ReturnType<typeof jobsControlPlaneOf>
  target: KeepWarmTarget
  log: (line: string) => void
}): Promise<void> => {
  const instance = await args.client.get({ id: args.target.instanceId })
  if (instance.status_reason?.code === 'memory_not_saved') {
    args.log(
      `keep-warm ${args.target.instanceId}: agent37 slept it without saving memory, the next wake boots cold`,
    )
  }
  if (instance.status !== 'sleeping') return
  await args.plane.setSandboxStatus({
    sandboxInstanceId: args.target.instanceId,
    status: 'sleeping',
    at: new Date().toISOString(),
  })
  await recordSandboxRunClose({ sessionId: args.target.podSessionId })
}

export function buildPodKeepWarmGraph(): PodKeepWarmGraph {
  const log = (line: string) => triggerLog.log(line)
  const nowMs = () => Date.now()
  const agent37 = readPodsEnv().agent37
  if (agent37 === null) {
    const unconfigured = async () => {
      throw new Error('agent37 is not configured')
    }
    return {
      deps: {
        instances: async () => [],
        sessions: async () => [],
        wake: unconfigured,
        pause: unconfigured,
        sleepIfIdle: unconfigured,
        settled: unconfigured,
        nowMs,
        log,
      },
    }
  }
  const client = liveAgent37Client({ apiKey: agent37.apiKey })
  const plane = jobsControlPlaneOf({ db })
  return {
    deps: {
      instances: async () => (await listAllAgent37Instances({ client })).map(keepWarmInstanceOf),
      sessions: readKeepWarmSessions,
      wake: ({ instanceId }) => wakeInstance({ client, instanceId }),
      pause: ({ ms }) => pauseFor(ms),
      sleepIfIdle: ({ target }) => sleepIfIdle({ client, target, log }),
      settled: ({ target }) => settled({ client, plane, target, log }),
      nowMs,
      log,
    },
  }
}
