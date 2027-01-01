import { abandonCall, mayExistInPod } from './call-signal'
import { DaemonUnreachableError, ReadyTimeoutError } from './errors'
import type { CallTimers } from './remote-calls'
import type { Pending } from './remote-calls-frames'

export const HOST_DEADLINE_GRACE_MS = 15_000

const foregroundDeadlineOf = (call: Pending): number | undefined =>
  call.op.op === 'exec' && call.op.shellId !== undefined ? call.op.deadlineMs : undefined

const unreachable = (call: Pending): DaemonUnreachableError =>
  new DaemonUnreachableError({
    mayHaveStarted: mayExistInPod(call) || call.dispatchBootId !== undefined,
  })

export const unansweredErrorOf = (args: { call: Pending; error: Error }): Error =>
  args.error instanceof ReadyTimeoutError &&
  foregroundDeadlineOf(args.call) !== undefined &&
  args.call.dispatchBootId !== undefined
    ? unreachable(args.call)
    : args.error

export const watchForegroundDeadline = (args: {
  call: Pending
  pending: Map<string, Pending>
  timers: CallTimers
  isDetached(): boolean
}): void => {
  const { call, pending, timers } = args
  const deadlineMs = foregroundDeadlineOf(call)
  if (deadlineMs === undefined) return

  let timer: unknown
  let deliveredBefore: number | undefined

  const arm = (ms: number): void => {
    timers.clearTimeout(timer)
    timer = timers.setTimeout(handleExpiry, ms)
  }
  const handleExpiry = (): void => {
    if (call.done || args.isDetached()) return
    if (deliveredBefore === undefined || call.delivered > deliveredBefore) {
      deliveredBefore = call.delivered
      arm(HOST_DEADLINE_GRACE_MS)
      return
    }
    abandonCall({ call, pending, error: unreachable(call) })
  }

  const detachSignal = call.detach
  call.detach = () => {
    detachSignal?.()
    timers.clearTimeout(timer)
  }
  call.acceptedByDaemon = () => {
    call.acceptedByDaemon = undefined
    deliveredBefore = undefined
    arm(deadlineMs)
  }
  arm(deadlineMs)
}
