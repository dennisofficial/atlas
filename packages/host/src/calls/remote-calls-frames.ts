import { ECallFailure, ECallStatus, EExecOutcome } from '@dltech/atlas-protocol'
import type { DaemonFrame, CallOp, CallResult } from '@dltech/atlas-protocol'

import { OpMismatchError, interruptedMessage, type DaemonAnswer } from './errors'
import type { DaemonLink } from './link'

export type Waiter = {
  settle(result: CallResult): void
  reject?: ((error: Error) => void) | undefined
  onOutput?: ((bytes: Uint8Array) => void) | undefined
  detach?: (() => void) | undefined
}

export type Pending = {
  key: string
  op: CallOp
  waiters: Waiter[]
  controller: AbortController
  delivered: number
  sent: boolean
  armed: boolean
  ready: boolean
  done: boolean
  awaitingAnswer: boolean
  waiting: boolean
  attachOnly?: boolean | undefined
  replayed?: boolean | undefined
  dispatchBootId?: string | undefined
  detachOnHandoff?: boolean | undefined
  detach?: (() => void) | undefined
  acceptedByDaemon?: (() => void) | undefined
}

export const interruptedResult = (op: string): CallResult =>
  failedResult({ op, code: ECallFailure.Interrupted, message: interruptedMessage(op) })

export const rejectPending = (args: { pending: Map<string, Pending>; error: Error }): void => {
  for (const call of [...args.pending.values()]) {
    if (call.done) continue
    call.done = true
    args.pending.delete(call.key)
    call.detach?.()
    for (const waiter of call.waiters) waiter.reject?.(args.error)
  }
}

export const failedResult = (args: {
  op: string
  code: ECallFailure
  message: string
}): CallResult => ({
  status: ECallStatus.Failed,
  op: args.op,
  error: { code: args.code, message: args.message },
})

const handoffSettled = new WeakSet<object>()

export const handedOffResult = (call: { op: CallOp; delivered: number }): CallResult => {
  const result: CallResult =
    call.op.op !== 'exec'
      ? failedResult({
          op: call.op.op,
          code: ECallFailure.Internal,
          message: interruptedMessage(call.op.op),
        })
      : {
          status: ECallStatus.Ok,
          op: 'exec',
          value: {
            exitCode: null,
            signal: 'SIGTERM',
            outcome: EExecOutcome.TimedOut,
            outputBytes: call.delivered,
          },
        }
  handoffSettled.add(result)
  return result
}

export const wasHandedOff = (result: CallResult): boolean => handoffSettled.has(result)

export const cancelledResult = (call: Pending): CallResult => {
  if (call.op.op !== 'exec') {
    return failedResult({ op: call.op.op, code: ECallFailure.Cancelled, message: 'cancelled' })
  }
  return {
    status: ECallStatus.Ok,
    op: 'exec',
    value: {
      exitCode: null,
      signal: 'SIGTERM',
      outcome: EExecOutcome.Cancelled,
      outputBytes: call.delivered,
    },
  }
}

export type FrameSink = {
  pending: Map<string, Pending>
  settleAck(args: { key: string; found: boolean }): boolean
  link: DaemonLink
  settle(call: Pending, result: CallResult): void
  settleError(call: Pending, error: Error): void
  sendRun(call: Pending): void
  failAll(error: Error): void
  handleHelloReply(frame: {
    bootId: string
    version: string
    capabilities?: readonly string[] | undefined
  }): void
  answered(key: string, state: DaemonAnswer): void
  scopeCancelled(args: { scope: string; cancelled: readonly string[] }): void
  emitEvent(frame: Extract<DaemonFrame, { kind: 'event' }>): void
}

export const handleDaemonFrame = (state: FrameSink, frame: DaemonFrame): void => {
  if (frame.kind === 'hello-reply') {
    state.handleHelloReply(frame)
    return
  }
  if (frame.kind === 'answered') {
    state.answered(frame.key, frame.state)
    return
  }
  if (frame.kind === 'scope-cancelled') {
    state.scopeCancelled({ scope: frame.scope, cancelled: frame.cancelled })
    return
  }
  if (frame.kind === 'output') {
    const call = state.pending.get(frame.key)
    if (call === undefined || frame.offset < call.delivered) return
    const bytes = Buffer.from(frame.bytes, 'base64')
    call.delivered = frame.offset + bytes.length
    const view = new Uint8Array(bytes)
    for (const waiter of call.waiters) waiter.onOutput?.(view)
    return
  }
  if (frame.kind === 'result') {
    handleResult(state, frame)
    return
  }
  if (frame.kind === 'event') {
    state.emitEvent(frame)
    return
  }
  if (frame.kind === 'run-reply') {
    state.pending.get(frame.key)?.acceptedByDaemon?.()
    return
  }
  if (frame.kind === 'health') return
  if (frame.kind === 'pong') return
  if (frame.kind === 'acked') {
    state.settleAck({ key: frame.key, found: true })
    return
  }
  handleErrorFrame(state, frame)
}

const handleResult = (state: FrameSink, frame: { key: string; result: CallResult }): void => {
  const call = state.pending.get(frame.key)
  if (call === undefined) return
  if (frame.result.op !== call.op.op) {
    state.failAll(
      new OpMismatchError({ key: frame.key, expected: call.op.op, actual: frame.result.op }),
    )
    return
  }
  state.settle(call, frame.result)
}

const handleErrorFrame = (
  state: FrameSink,
  frame: { key?: string | undefined; errorKind: string; message: string },
): void => {
  if (frame.key !== undefined) state.answered(frame.key, 'unavailable')
  if (frame.key !== undefined && state.settleAck({ key: frame.key, found: false })) return
  if (frame.errorKind === 'stale-epoch') return
  if (frame.key !== undefined && frame.errorKind === 'unknown-key') {
    const call = state.pending.get(frame.key)
    if (call === undefined || !call.sent) return
    if (call.controller.signal.aborted) {
      state.settle(call, cancelledResult(call))
      return
    }
    state.sendRun(call)
    return
  }
  const call = frame.key === undefined ? undefined : state.pending.get(frame.key)
  if (call !== undefined) {
    state.settleError(call, new Error(`${frame.errorKind}: ${frame.message}`))
  }
}
