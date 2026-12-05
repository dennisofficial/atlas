import { DAEMON_READY_DEADLINE_MS, SandboxUnavailableError } from '@dltech/atlas-host'

import { EWakeFailure, EWakeStage, WakeFailedError } from './wake-failure'

export { DAEMON_READY_DEADLINE_MS }

export const DAEMON_READY_DEADLINE_MESSAGE =
  'Agent37 reports the pod running, but the Atlas daemon in it did not answer within 2 minutes'

export const daemonDeadlineFailureOf = (args: {
  instanceId?: string | undefined
  elapsedMs?: number | undefined
  retries?: number | undefined
  last?: { status: number; code: string } | undefined
}): WakeFailedError =>
  new WakeFailedError({
    message: DAEMON_READY_DEADLINE_MESSAGE,
    report: {
      reason: EWakeFailure.Deadline,
      stage: EWakeStage.Daemon,
      instanceId: args.instanceId,
      elapsedMs: Math.round(args.elapsedMs ?? 0),
      retries: args.retries ?? 0,
      lastStatus: args.last?.status,
      lastCode: args.last?.code,
      error: DAEMON_READY_DEADLINE_MESSAGE,
    },
  })

export const abortedWake = (args: {
  signal: AbortSignal
  detail?: (() => string) | undefined
}): Promise<never> =>
  new Promise((_, reject) => {
    const fail = (): void =>
      reject(
        new SandboxUnavailableError(
          `waking the sandbox was cancelled${
            args.detail === undefined ? '' : ` (${args.detail()})`
          }`,
        ),
      )
    if (args.signal.aborted) fail()
    else args.signal.addEventListener('abort', fail, { once: true })
  })

export type DeadlineHold = <T>(work: Promise<T>) => Promise<T>

export const withinDeadline = async <T>(args: {
  work: (signal: AbortSignal, hold: DeadlineHold) => Promise<T>
  ms: number
  onDeadline: () => Error
  signal?: AbortSignal | undefined
}): Promise<T> => {
  const stopped = new AbortController()
  const workSignal =
    args.signal === undefined ? stopped.signal : AbortSignal.any([args.signal, stopped.signal])
  let timer: ReturnType<typeof setTimeout> | undefined
  let expire: (failure: Error) => void = () => undefined
  const expired = new Promise<never>((_, reject) => {
    expire = reject
  })
  expired.catch(() => undefined)
  const arm = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      expire(args.onDeadline())
      stopped.abort()
    }, args.ms)
    timer.unref?.()
  }
  const hold: DeadlineHold = async (work) => {
    clearTimeout(timer)
    try {
      return await work
    } finally {
      if (!stopped.signal.aborted) arm()
    }
  }
  arm()
  try {
    return await Promise.race([args.work(workSignal, hold), expired])
  } finally {
    clearTimeout(timer)
    stopped.abort()
  }
}
