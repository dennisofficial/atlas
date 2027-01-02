import { ECallState, stepCalls, type SteppedCall, type SteppedCalls } from '@dltech/atlas-core'

import { ERunState } from '../frames'
import type { CallOp, CallResult, DaemonEvent, OpName } from '../ops'
import { ECallFailure } from '../ops'
import type { CallSink } from './call-output'
import { ECallJournalState, type CallJournal, type CallStore } from './call-store'
import type { RegisteredOp } from './group'
import { journalFailureMessage } from './journal-failure'
import type { KeyLock } from './key-lock'
import { ECallWork, LiveCall } from './live-call'
import { type LedgerOutcome, restarting, staleEpoch } from './outcomes'
import { interruptedByRestart } from './results'
import type { RunArrivals } from './run-arrivals'

export type CallRunArgs = {
  key: string
  epoch: number
  op: CallOp
  owner: object
  sink: CallSink
  fromOffset: number
  onReply(state: ERunState): void
}

export type LiveCallPort = {
  store: CallStore
  lock: KeyLock
  calls: Map<string, LiveCall>
  ops: ReadonlyMap<OpName, RegisteredOp>
  arrivals: RunArrivals
  epoch(): number
  halted(): boolean
  window(key: string): SteppedCalls
  commit(stepped: SteppedCall, key: string): void
  publish(event: DaemonEvent): void
  onRunning(promise: Promise<void>, args: { work: ECallWork }): void
  onFault(args: { key?: string | undefined; error: unknown }): void
  onRunningSpawned(args: { key: string; running: Promise<void> }): void
  settle(args: { key: string; call: LiveCall; result: CallResult }): void
  discard(key: string): Promise<void>
}

export const abandonCall = async (port: LiveCallPort, args: { key: string }): Promise<void> => {
  const stepped = stepCalls({
    state: port.window(args.key),
    input: { type: 'abandon', key: args.key },
  })
  port.commit(stepped, args.key)
  port.calls.delete(args.key)
  await port.discard(args.key)
}

export const adoptCall = async (
  port: LiveCallPort,
  args: CallRunArgs & { stored: CallJournal },
): Promise<LedgerOutcome> => {
  const call = new LiveCall({
    key: args.key,
    op: args.op,
    epoch: args.epoch,
    store: port.store,
    abort: new AbortController(),
    storedBytes: args.stored.outputBytes,
    onFault: port.onFault,
  })
  port.calls.set(args.key, call)
  const settle = (result: CallResult): void => port.settle({ key: args.key, call, result })
  if (args.stored.state === ECallJournalState.Done) {
    call.output.close()
    settle(args.stored.result)
  } else {
    await call.persist(interruptedByRestart(args.op.op), settle)
  }
  args.onReply(isRunning(port, args.key) ? ERunState.Running : ERunState.Done)
  call.output.attach({ owner: args.owner, sink: args.sink, fromOffset: args.fromOffset })
  return { ok: true }
}

export const spawnCall = async (
  port: LiveCallPort,
  args: CallRunArgs & { handler: RegisteredOp; arrival: number },
): Promise<LedgerOutcome> => {
  const call = new LiveCall({
    key: args.key,
    op: args.op,
    epoch: args.epoch,
    store: port.store,
    abort: port.arrivals.controllerFor({ key: args.key, arrival: args.arrival }),
    onFault: port.onFault,
  })
  port.calls.set(args.key, call)
  const settle = (result: CallResult): void => port.settle({ key: args.key, call, result })
  const journalFailure = await call.journalRunning()
  if (port.halted()) return restarting()
  if (journalFailure !== undefined) {
    const what = 'the call journal could not be written'
    const result = call.failure(
      ECallFailure.PersistFailed,
      journalFailureMessage({ error: journalFailure.error, what }),
    )
    settle(result)
    return { ok: true }
  }
  if (port.epoch() > args.epoch) {
    await abandonCall(port, { key: args.key })
    return staleEpoch(args.epoch)
  }
  if (call.abort.signal.aborted) {
    const message = `${args.key} was cancelled before it started`
    await call.persist(call.failure(ECallFailure.Cancelled, message), settle)
    return { ok: true }
  }
  launchCall(port, { key: args.key, call, handler: args.handler })
  return { ok: true }
}

export const launchCall = (
  port: LiveCallPort,
  args: { key: string; call: LiveCall; handler: RegisteredOp },
): void => {
  const running: Promise<void> = executeCall(port, args).catch((error: unknown) =>
    port.onFault({ key: args.key, error }),
  )
  const work = args.handler.resume === undefined ? ECallWork.Fixed : ECallWork.Resumable
  port.onRunning(running, { work })
  port.onRunningSpawned({ key: args.key, running })
}

const executeCall = async (
  port: LiveCallPort,
  args: { key: string; call: LiveCall; handler: RegisteredOp },
): Promise<void> => {
  const { call } = args
  const ran = await call.run(args.handler, port.publish)
  const result = call.interrupted ? interruptedByRestart(call.op.op) : ran
  await port.lock.run({
    key: args.key,
    task: () => call.persist(result, (done) => port.settle({ key: args.key, call, result: done })),
  })
}

const isRunning = (port: LiveCallPort, key: string): boolean =>
  port.window(key).calls[key] === ECallState.Running
