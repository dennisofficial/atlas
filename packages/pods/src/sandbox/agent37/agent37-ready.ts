import { EPodStart } from '../sandbox-provider'
import type { WakeFailedError } from '../wake-failure'
import { Agent37Error, type Agent37Client } from './agent37-client'
import {
  AGENT37_POLL_MS,
  AGENT37_NO_DEADLINE_MS,
  AGENT37_REISSUE_POLLS,
  pollPause,
} from './agent37-poll'
import { agent37WakeFailureOf } from './agent37-provider-failure'
import type { Agent37Instance } from './agent37-types'
import { agent37WakingLimitOf } from './agent37-waking-limit'
import {
  ASLEEP_STATUSES,
  TRANSIENT_STATUSES,
  agent37SleptForMsOf,
  repairAgent37IfWedged,
  settleAgent37Instance,
  type Agent37Transient,
} from './agent37-lifecycle'

const stampedReadsOf = (client: Agent37Client): { client: Agent37Client; lastReadAt(): string } => {
  let readAt = new Date().toISOString()
  return {
    client: {
      ...client,
      get: (getArgs) => {
        readAt = new Date().toISOString()
        return client.get(getArgs)
      },
    },
    lastReadAt: () => readAt,
  }
}

export type Agent37RunningReport = {
  instanceStartMs: number
  startCallMs: number
  runningWaitMs: number
  settleWaitMs: number
  sleptForMs?: number | undefined
  instance: Agent37Instance
  readAt: string
}

// https://www.agent37.com/docs/agents-api/errors — a call that times out, a 202 `starting` and a 409
// `try_again` are all answers another start can change. A 401 or a capacity refusal is not, and
// watching the instance for it spends the wake on an answer that will not change.
const startRefusalSwallowedOf = (error: unknown): boolean =>
  error instanceof Agent37Error ? error.retryable : true

// https://www.agent37.com/docs/agents-api/instances/start — the answer only names the instance and
// its status, and a call that times out can leave Agent37 bringing the instance up all the same, so
// the start is followed by reads of the instance rather than by its answer. Agent37 leaves the
// instance asleep until it acts on the call, so a read that finds it asleep while the call is
// pending is not yet an answer.
const startWatchingGivenUpOf = async (args: {
  start: (signal: AbortSignal) => Promise<unknown>
  read: () => Promise<Agent37Instance | null>
  givenUp: (seen: Agent37Instance) => WakeFailedError | null
  pollMs: number
  signal?: AbortSignal | undefined
}): Promise<void> => {
  const stopped = new AbortController()
  const stopSignal =
    args.signal === undefined ? stopped.signal : AbortSignal.any([stopped.signal, args.signal])
  let startSettled = false
  const started = args.start(stopSignal).then(
    () => {
      startSettled = true
    },
    (error: unknown) => {
      startSettled = true
      if (!startRefusalSwallowedOf(error)) throw error
    },
  )
  started.catch(() => undefined)
  const watching = (async (): Promise<void> => {
    for (;;) {
      await pollPause({ ms: args.pollMs, signal: stopSignal })
      const seen = await args.read()
      if (seen === null) continue
      const failure = args.givenUp(seen)
      if (failure !== null) throw failure
      if (TRANSIENT_STATUSES.has(seen.status)) continue
      if (ASLEEP_STATUSES.has(seen.status) && !startSettled) continue
      return
    }
  })()
  watching.catch(() => undefined)
  try {
    await Promise.race([started, watching])
  } finally {
    stopped.abort()
  }
}

/**
 * https://www.agent37.com/docs/agents-api/instances/start — a checkpointed instance answers nothing
 * on its ports until it is started, so a wake that only waited for the daemon spent its budget on a
 * pod that was never coming back.
 */
export const readyAgent37Instance = async (args: {
  client: Agent37Client
  id: string
  pollMs?: number | undefined
  signal?: AbortSignal | undefined
  monotonicNow?: (() => number) | undefined
  wallNow?: (() => number) | undefined
  wakeStartedAtMs?: number | undefined
  onRunning?: ((report: Agent37RunningReport) => void) | undefined
  log?: ((line: string) => void) | undefined
}): Promise<EPodStart> => {
  const now = args.monotonicNow ?? (() => performance.now())
  const wallNow = args.wallNow ?? Date.now
  const pollMs = args.pollMs ?? AGENT37_POLL_MS
  const wakeStartedAtMs = args.wakeStartedAtMs ?? wallNow()
  const reads = stampedReadsOf(args.client)
  const wakingLimit = agent37WakingLimitOf({ now })
  const failureOf = (seen: Agent37Instance, waitingForMs: number): WakeFailedError | null =>
    agent37WakeFailureOf({
      instance: seen,
      elapsedMs: waitingForMs,
      readStartedAt: reads.lastReadAt(),
      wakeStartedAtMs,
    }) ?? wakingLimit(seen)
  const failOnProviderFailure = (seen: Agent37Transient): void => {
    const failure = failureOf(seen.instance, seen.waitingForMs)
    if (failure !== null) throw failure
  }
  const settleNow = async (): Promise<Agent37Instance> =>
    await settleAgent37Instance({
      client: reads.client,
      id: args.id,
      budgetMs: AGENT37_NO_DEADLINE_MS,
      ...(args.pollMs === undefined ? {} : { pollMs: args.pollMs }),
      ...(args.signal === undefined ? {} : { signal: args.signal }),
      onTransient: failOnProviderFailure,
      ...(args.log === undefined ? {} : { log: args.log }),
    })
  const settlingAt = now()
  const instance = await settleNow()
  const settleWaitMs = Math.max(0, now() - settlingAt)
  const settledAt = reads.lastReadAt()
  const settledFailure = failureOf(instance, settleWaitMs)
  if (settledFailure !== null) throw settledFailure
  if (ASLEEP_STATUSES.has(instance.status)) {
    args.signal?.throwIfAborted()
    const sleptForMs = agent37SleptForMsOf({ instance, atMs: wallNow() })
    const startingAt = now()
    const reissueMs = pollMs * AGENT37_REISSUE_POLLS
    for (;;) {
      const attemptAt = now()
      await startWatchingGivenUpOf({
        start: (startSignal) => args.client.start({ id: args.id, retryUntil: startSignal }),
        read: () => reads.client.get({ id: args.id }).catch(() => null),
        pollMs,
        ...(args.signal === undefined ? {} : { signal: args.signal }),
        givenUp: (seen) => failureOf(seen, Math.max(0, now() - startingAt)),
      })
      const startedCallAt = now()
      const running = await settleNow()
      if (running.status === 'running') {
        const runningAt = now()
        args.onRunning?.({
          instanceStartMs: Math.max(0, runningAt - attemptAt),
          startCallMs: Math.max(0, startedCallAt - attemptAt),
          runningWaitMs: Math.max(0, runningAt - startedCallAt),
          settleWaitMs,
          ...(sleptForMs === undefined ? {} : { sleptForMs }),
          instance: running,
          readAt: reads.lastReadAt(),
        })
        return EPodStart.Woke
      }
      const failure = failureOf(running, Math.max(0, now() - startingAt))
      if (failure !== null) throw failure
      if (!ASLEEP_STATUSES.has(running.status)) {
        throw new Error(
          `agent37 instance ${args.id} woke as "${running.status}" instead of running`,
        )
      }
      args.log?.(
        `agent37 instance ${args.id} is ${running.status} again after a start; starting it again`,
      )
      await pollPause({
        ms: Math.max(reissueMs - (now() - attemptAt), pollMs),
        ...(args.signal === undefined ? {} : { signal: args.signal }),
      })
    }
  }
  if (instance.status !== 'running') {
    throw new Error(`agent37 instance ${args.id} is ${instance.status} instead of running`)
  }
  args.onRunning?.({
    instanceStartMs: 0,
    startCallMs: 0,
    runningWaitMs: 0,
    settleWaitMs,
    instance,
    readAt: settledAt,
  })
  const repaired = await repairAgent37IfWedged({
    client: args.client,
    id: args.id,
    ...(args.pollMs === undefined ? {} : { pollMs: args.pollMs }),
    ...(args.signal === undefined ? {} : { signal: args.signal }),
    ...(args.log === undefined ? {} : { log: args.log }),
  })
  return repaired ? EPodStart.Repaired : EPodStart.Running
}
