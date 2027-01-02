import { stepCalls } from '@dltech/atlas-core'

import { CallFailureError, ECallFailure } from '../ops'
import type { RegisteredOp } from './group'
import { LiveCall } from './live-call'
import { launchCall, type LiveCallPort } from './live-calls'
import { interruptedByRestartMessageOf } from './results'

const resuming = (handler: RegisteredOp & { resume: RegisteredOp['run'] }): RegisteredOp => ({
  op: handler.op,
  resume: handler.resume,
  run: async (args) => {
    const value = await handler.resume(args)
    if (value !== null) return value
    throw new CallFailureError({
      code: ECallFailure.Interrupted,
      message: interruptedByRestartMessageOf(args.op.op),
    })
  },
})

const canResume = (
  handler: RegisteredOp | undefined,
): handler is RegisteredOp & { resume: RegisteredOp['run'] } => handler?.resume !== undefined

export const resumeCalls = async (port: LiveCallPort): Promise<void> => {
  const running = (await port.store.listRunning?.()) ?? []
  for (const { key, journal } of running) {
    const handler = port.ops.get(journal.op.op)
    if (!canResume(handler)) continue
    const call = new LiveCall({
      key,
      op: journal.op,
      epoch: journal.epoch,
      store: port.store,
      abort: new AbortController(),
      onFault: port.onFault,
    })
    port.calls.set(key, call)
    const stepped = stepCalls({
      state: port.window(key),
      input: { type: 'run', key, dispatched: true, epoch: port.epoch() },
    })
    port.commit(stepped, key)
    launchCall(port, { key, call, handler: resuming(handler) })
  }
}
