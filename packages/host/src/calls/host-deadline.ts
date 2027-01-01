import { abandonCall, mayExistInPod } from './call-signal'
import { DaemonUnreachableError } from './errors'
import type { CallTimers } from './remote-calls'
import type { Pending } from './remote-calls-frames'

export const HOST_DEADLINE_GRACE_MS = 15_000

const foregroundDeadlineOf = (call: Pending): number | undefined =>
  call.op.op === 'exec' && call.op.shellId !== undefined ? call.op.deadlineMs : undefined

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
  let deliveredBefore = call.delivered

  const arm = (ms: number): void => {
    timers.clearTimeout(timer)
    timer = timers.setTimeout(handleExpiry, ms)
  }
  const handleExpiry = (): void => {
    if (call.done || args.isDetached()) return
    if (call.delivered > deliveredBefore) {
      deliveredBefore = call.delivered
      arm(HOST_DEADLINE_GRACE_MS)
      return
    }
    abandonCall({
      call,
      pending,
      error: new DaemonUnreachableError({ mayHaveStarted: mayExistInPod(call) }),
    })
  }

  const detachSignal = call.detach
  call.detach = () => {
    detachSignal?.()
    timers.clearTimeout(timer)
  }
  call.acceptedByDaemon = () => {
    call.acceptedByDaemon = undefined
    arm(deadlineMs + HOST_DEADLINE_GRACE_MS)
  }
  arm(deadlineMs + HOST_DEADLINE_GRACE_MS)
}
