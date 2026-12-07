import { controlTxOf } from '@dltech/atlas-control/postgres'
import { db, or } from '@dltech/atlas-db'
import {
  AGENT37_POD_SESSION_KEY,
  jobsControlPlaneOf,
  listAllAgent37Instances,
  liveAgent37Client,
  readPodsEnv,
  recordSandboxRunClose,
  waitForAgent37Instance,
  type Agent37Client,
  type Agent37Instance,
  type KeepWarmDeps,
  type KeepWarmInstance,
  type KeepWarmSession,
  type KeepWarmTarget,
} from '@dltech/atlas-pods'
import { DAEMON_PORT } from '@dltech/atlas-protocol'
import { triggerLog } from '../trigger-logger'
import { keepWarmLeaseOf, sleepUnderFence } from './keep-warm-fence'

const WAKE_BUDGET_MS = 12 * 60_000
const RUNNING_BUDGET_MS = 10 * 60_000
const DAEMON_BUDGET_MS = 3 * 60_000
const DAEMON_POLL_MS = 1000

export type PodKeepWarmGraph = { deps: KeepWarmDeps }

const pauseFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const keepWarmInstanceOf = (instance: Agent37Instance): KeepWarmInstance => ({
  id: instance.id,
  status: instance.status,
  sleptAtMs:
    instance.slept_at === null || instance.slept_at === undefined ? null : instance.slept_at * 1000,
  podSessionId: instance.metadata?.[AGENT37_POD_SESSION_KEY],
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
      sleepIfIdle: ({ target }) => sleepUnderFence({ db, client, target, log }),
      settled: ({ target }) => settled({ client, plane, target, log }),
      nowMs,
      log,
    },
  }
}
