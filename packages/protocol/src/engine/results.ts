import { interruptedByRestartMessage } from '@dltech/atlas-core'

import {
  ECallFailure,
  ECallStatus,
  callFailureOf,
  okCallResultSchema,
  type CallOp,
  type CallResult,
  type OpName,
} from '../ops'
import type { CallContext, RegisteredOp } from './group'

export const failedResult = (args: {
  op: OpName
  code: ECallFailure
  message: string
}): CallResult => ({
  status: ECallStatus.Failed,
  op: args.op,
  error: { code: args.code, message: args.message },
})

export const interruptedByRestartMessageOf = (op: OpName): string => interruptedByRestartMessage(op)

export const interruptedByRestart = (op: OpName): CallResult =>
  failedResult({
    op,
    code: ECallFailure.Interrupted,
    message: interruptedByRestartMessageOf(op),
  })

export const notStartedByRestart = (op: OpName): CallResult =>
  failedResult({
    op,
    code: ECallFailure.Interrupted,
    message: `${op} was still being recorded when the daemon restarted, so it did not start — it is safe to repeat it`,
  })

export const expiredRecordResult = (args: { key: string; op: OpName }): CallResult =>
  failedResult({
    op: args.op,
    code: ECallFailure.Interrupted,
    message: `The pod dropped the record of ${args.key} because nothing collected its result in time, so it did not run again. Its effect is unknown — check before repeating it.`,
  })

const nextStepOf = (op: OpName): string =>
  op === 'browser.act'
    ? 'It is unknown whether the action happened, so check the page before you repeat it.'
    : 'Narrow the path, glob or pattern and try again.'

export const deadlineMessage = (args: { op: OpName; deadlineMs: number }): string =>
  `${args.op} did not finish within ${Math.ceil(args.deadlineMs / 1000)} s, so the pod stopped it. ${nextStepOf(args.op)}`

const runUntilDeadline = async (args: {
  handler: RegisteredOp
  op: CallOp
  ctx: CallContext
  deadlineMs: number
}): Promise<CallResult> => {
  const expiry = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<CallResult>((resolve) => {
    timer = setTimeout(() => {
      expiry.abort()
      resolve(
        failedResult({
          op: args.op.op,
          code: ECallFailure.Internal,
          message: deadlineMessage({ op: args.op.op, deadlineMs: args.deadlineMs }),
        }),
      )
    }, args.deadlineMs)
  })
  const signal = AbortSignal.any([args.ctx.signal, expiry.signal])
  try {
    return await Promise.race([
      invokeHandler({ handler: args.handler, op: args.op, ctx: { ...args.ctx, signal } }),
      expired,
    ])
  } finally {
    clearTimeout(timer)
  }
}

export const invokeOp = async (args: {
  handler: RegisteredOp
  op: CallOp
  ctx: CallContext
}): Promise<CallResult> => {
  const { deadlineMs } = args.handler
  if (deadlineMs === undefined) return await invokeHandler(args)
  return await runUntilDeadline({ ...args, deadlineMs })
}

export class EffectsUnknownError extends Error {}

const invokeHandler = async (args: {
  handler: RegisteredOp
  op: CallOp
  ctx: CallContext
}): Promise<CallResult> => {
  const name = args.op.op
  try {
    const value = await args.handler.run({ op: args.op, ctx: args.ctx })
    const parsed = okCallResultSchema.safeParse({ status: ECallStatus.Ok, op: name, value })
    if (parsed.success) return parsed.data
    return failedResult({
      op: name,
      code: ECallFailure.Internal,
      message: `${name} returned an invalid value: ${parsed.error.message}`,
    })
  } catch (error) {
    if (error instanceof EffectsUnknownError) return interruptedByRestart(name)
    const failure = callFailureOf(error)
    return failedResult({ op: name, code: failure.code, message: failure.message })
  }
}
