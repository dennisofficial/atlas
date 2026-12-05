import { EPodStart } from '../sandbox-provider'
import type { DeadlineHold } from '../wake-deadline'
import { EWakeFailure, EWakeStage, WakeFailedError } from '../wake-failure'
import { isAgent37Missing, type Agent37Client } from './agent37-client'
import { waitForAgent37Instance } from './agent37-daemon'
import {
  AGENT37_NO_DEADLINE_MS,
  AGENT37_POLL_MS,
  agent37PollReadOf,
  agent37StatusLogOf,
  pollPause,
  TRANSIENT_STATUSES,
} from './agent37-poll'
import { agent37WakeFailureOf } from './agent37-provider-failure'
import type { Agent37Health, Agent37Instance } from './agent37-types'

export { TRANSIENT_STATUSES }
export const ASLEEP_STATUSES: ReadonlySet<string> = new Set(['sleeping', 'stopped'])

export const AGENT37_WEDGED_RESTARTS = 3
export const AGENT37_REPAIR_HEALTH_BUDGET_MS = 10 * 60_000

const secondsOf = (ms: number): number => Math.floor(ms / 1000)
const minutesOf = (ms: number): number => Math.floor(ms / 60_000)

export const agent37RepairHealthFailureOf = (args: {
  instanceId: string
  budgetMs: number
}): WakeFailedError => {
  const message = `Agent37 reports the pod running, but its health check did not pass within ${minutesOf(
    args.budgetMs,
  )} min after Atlas reset it`
  return new WakeFailedError({
    message,
    report: {
      reason: EWakeFailure.Deadline,
      stage: EWakeStage.Instance,
      instanceId: args.instanceId,
      elapsedMs: args.budgetMs,
      retries: 0,
      lastStatus: undefined,
      lastCode: undefined,
      error: message,
    },
  })
}

export const agent37WedgedOf = (health: Agent37Health | null): boolean =>
  health !== null && !health.running && health.restart_count >= AGENT37_WEDGED_RESTARTS

// https://www.agent37.com/docs/agents-api/instances — `slept_at` is the epoch second the instance
// went to sleep, and Agent37 rebuilds an instance that slept long before it runs again, so the sleep
// age is what explains a wake that takes minutes.
export const agent37SleptForMsOf = (args: {
  instance: Agent37Instance
  atMs: number
}): number | undefined => {
  if (!ASLEEP_STATUSES.has(args.instance.status)) return undefined
  const sleptAt = args.instance.slept_at
  if (sleptAt === undefined || sleptAt === null) return undefined
  return Math.max(0, args.atMs - sleptAt * 1000)
}

export type Agent37Transient = { instance: Agent37Instance; waitingForMs: number }

// https://www.agent37.com/docs/agents-api/instances/resize — a host move leaves the instance in
// `updating` after the request answers 202, and every call on it answers 409 `try_again` until it
// settles, so a sleep or exec that starts during the move spends its retries for nothing.
export const settleAgent37Instance = async (args: {
  client: Agent37Client
  id: string
  budgetMs?: number | undefined
  pollMs?: number | undefined
  signal?: AbortSignal | undefined
  onTransient?: ((args: Agent37Transient) => Promise<void> | void) | undefined
  log?: ((line: string) => void) | undefined
}): Promise<Agent37Instance> => {
  const budgetMs = args.budgetMs ?? AGENT37_NO_DEADLINE_MS
  const pollMs = args.pollMs ?? AGENT37_POLL_MS
  const watchingAt = Date.now()
  const deadline = watchingAt + budgetMs
  const statusNote = agent37StatusLogOf({
    instanceId: args.id,
    ...(args.log === undefined ? {} : { log: args.log }),
  })
  for (;;) {
    args.signal?.throwIfAborted()
    const instance = await agent37PollReadOf({
      read: () => args.client.get({ id: args.id }),
      instanceId: args.id,
      signal: args.signal,
      log: args.log,
    })
    if (instance === null) {
      await pollPause({ ms: pollMs, signal: args.signal })
      continue
    }
    if (!TRANSIENT_STATUSES.has(instance.status)) return instance
    if (Date.now() >= deadline) {
      throw new Error(
        `agent37 instance ${args.id} stayed ${instance.status} for ${secondsOf(
          budgetMs,
        )}s instead of settling`,
      )
    }
    statusNote(instance.status)
    await args.onTransient?.({ instance, waitingForMs: Date.now() - watchingAt })
    await pollPause({ ms: pollMs, signal: args.signal })
  }
}

// https://www.agent37.com/docs/agents-api/instances/update.md — an update resets the operating
// system layer and keeps the disk at mount_path, which is the clean-slate repair for a container
// that crash-loops because that layer is full. The instance status stays `running` throughout, so
// the logs' health is the only signal that it is wedged.
export const repairAgent37IfWedged = async (args: {
  client: Agent37Client
  id: string
  healthBudgetMs?: number | undefined
  pollMs?: number | undefined
  signal?: AbortSignal | undefined
  hold?: DeadlineHold | undefined
  log?: ((line: string) => void) | undefined
}): Promise<boolean> => {
  const healthBudgetMs = args.healthBudgetMs ?? AGENT37_REPAIR_HEALTH_BUDGET_MS
  const pollMs = args.pollMs ?? AGENT37_POLL_MS
  const health = (await args.client.logs({ id: args.id, retryUntil: args.signal })).health
  if (!agent37WedgedOf(health)) return false
  const restarts = health === null ? 0 : health.restart_count
  args.log?.(
    `agent37 instance ${args.id} crash-loops (restart_count ${restarts}); resetting its os layer`,
  )
  args.signal?.throwIfAborted()
  const updatingAtMs = Date.now()
  await args.client.update({ id: args.id, retryUntil: args.signal })
  await waitForAgent37Instance({
    client: args.client,
    instanceId: args.id,
    ...(args.pollMs === undefined ? {} : { pollMs: args.pollMs }),
    signal: args.signal,
    givenUp: ({ instance, waitedMs }) =>
      agent37WakeFailureOf({ instance, elapsedMs: waitedMs, wakeStartedAtMs: updatingAtMs }),
    ...(args.hold === undefined ? {} : { hold: args.hold }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
  const deadline = Date.now() + healthBudgetMs
  for (;;) {
    args.signal?.throwIfAborted()
    const afterReset = await agent37PollReadOf({
      read: () => args.client.logs({ id: args.id, retryUntil: args.signal }),
      instanceId: args.id,
      signal: args.signal,
      log: args.log,
    })
    if (afterReset?.health?.running === true) return true
    if (Date.now() >= deadline) {
      throw agent37RepairHealthFailureOf({ instanceId: args.id, budgetMs: healthBudgetMs })
    }
    await pollPause({ ms: pollMs, signal: args.signal })
  }
}

export const agent37StartOf = (args: {
  created: boolean
  ready: EPodStart
  repairedLater: boolean
}): EPodStart => {
  if (args.created) return EPodStart.Created
  if (args.ready === EPodStart.Repaired || args.repairedLater) return EPodStart.Repaired
  return args.ready
}

export const sleepAgent37Instance = async (args: {
  client: Agent37Client
  id: string
  pollMs?: number | undefined
  signal?: AbortSignal | undefined
  log?: ((line: string) => void) | undefined
}): Promise<void> => {
  let instance: Agent37Instance
  try {
    instance = await settleAgent37Instance(args)
  } catch (failure) {
    if (isAgent37Missing(failure)) return
    throw failure
  }
  if (ASLEEP_STATUSES.has(instance.status)) return
  if (instance.status !== 'running') return
  await repairAgent37IfWedged(args)
  await args.client.sleep({ id: args.id })
}
