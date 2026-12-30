import {
  ECallError,
  ECallState,
  EDaemonAnswer,
  stepCalls,
  type SteppedCall,
  type SteppedCalls,
} from '@dltech/atlas-core'

import { EDaemonErrorKind, ERunState } from '../frames'
import { abortAllOf, cancelOf, ScopeCancels, type ScopeCancelOutcome } from './cancel-ops'
import { isReadOnlyOp, type CallResult, type DaemonEvent, type OpName } from '../ops'
import { type CallRetention } from './call-retention'
import { ECallJournalState, type CallJournal, type CallStore } from './call-store'
import { CallAges, evictDue } from './evictions'
import type { RegisteredOp } from './group'
import { KeyLock } from './key-lock'
import { LiveCall, answerFor, discardJournal, readJournal } from './live-call'
import { adoptCall, spawnCall, type CallRunArgs, type LiveCallPort } from './live-calls'
import { type LedgerOutcome, refused, staleEpoch, unknownKey } from './outcomes'
import { expiredRecordResult } from './results'
import { RoutedCallStore } from './routed-call-store'
import { RunArrivals } from './run-arrivals'
import { windowOf } from './window'

export type { CallRunArgs } from './live-calls'
export type { LedgerOutcome } from './outcomes'

export type CallLedgerArgs = {
  store: CallStore
  bootId: string
  ops: ReadonlyMap<OpName, RegisteredOp>
  publish(event: DaemonEvent): void
  onFault(args: { key?: string | undefined; error: unknown }): void
  onRunning(promise: Promise<void>): void
  retention?: CallRetention | undefined
  now?: (() => number) | undefined
}

export class CallLedger {
  private readonly bootId: string
  private readonly store: CallStore
  private readonly states = new Map<string, ECallState>()
  private readonly ages: CallAges
  private readonly lock = new KeyLock()
  private readonly calls = new Map<string, LiveCall>()
  private readonly arrivals = new RunArrivals()
  private readonly scopes = new ScopeCancels()
  private readonly pending = new Set<string>()
  private epoch = 0
  private runs = 0

  constructor(private readonly args: CallLedgerArgs) {
    this.bootId = args.bootId
    this.store = new RoutedCallStore(args.store)
    this.ages = new CallAges({ retention: args.retention, now: args.now })
  }

  async open(): Promise<void> {
    void this.store
      .prune({ isLive: (key) => this.isLive(key) })
      .catch((error: unknown) => this.args.onFault({ error }))
  }

  runCount(): number {
    return this.runs
  }

  retained(): { calls: number; finished: number; bytes: number } {
    return { calls: this.calls.size, finished: this.ages.size(), bytes: this.ages.bytes() }
  }

  hello(args: { epoch: number }): LedgerOutcome {
    const stepped = stepCalls({ state: this.window(), input: { type: 'hello', epoch: args.epoch } })
    if (stepped.effects.errors.includes(ECallError.StaleEpoch)) return staleEpoch(args.epoch)
    this.epoch = stepped.state.epoch
    return { ok: true }
  }

  run(args: CallRunArgs): Promise<LedgerOutcome> {
    const arrival = this.arrivals.arrive(args.key)
    const outcome = this.lock.run<LedgerOutcome>({
      key: args.key,
      task: () => this.withPending({ ...args, arrival }),
    })
    this.scopes.trackArrival({ key: args.key, done: outcome })
    return outcome.finally(() => this.arrivals.leave(args.key))
  }

  answer(args: { key: string }): Promise<EDaemonAnswer> {
    return this.lock.run({
      key: args.key,
      task: () =>
        answerFor({
          state: this.window(args.key),
          key: args.key,
          store: this.store,
          onFault: this.args.onFault,
        }),
    })
  }

  ack(args: { key: string; epoch: number }): Promise<LedgerOutcome> {
    return this.lock.run({
      key: args.key,
      task: async () => {
        const stepped = stepCalls({
          state: this.window(args.key),
          input: { type: 'ack', key: args.key, resultRecorded: true, epoch: args.epoch },
        })
        if (stepped.effects.errors.includes(ECallError.StaleEpoch)) return staleEpoch(args.epoch)
        const call = this.calls.get(args.key)
        if (call === undefined) {
          const stored = await this.readStored(args.key).catch(() => undefined)
          if (stored?.state !== ECallJournalState.Done) return unknownKey(args.key)
          if (args.epoch < this.epoch || args.epoch < stored.epoch) return staleEpoch(args.epoch)
          await this.discard(args.key)
          return { ok: true }
        }
        if (!stepped.effects.deleted.includes(args.key)) {
          return refused({
            errorKind: EDaemonErrorKind.NotDone,
            message: `${args.key} is still running`,
          })
        }
        this.commit(stepped, args.key)
        this.ages.forget(args.key)
        this.calls.delete(args.key)
        this.arrivals.forget(args.key)
        await call.output.drain()
        await this.discard(args.key)
        return { ok: true }
      },
    })
  }

  cancel(args: { key: string; epoch: number }): LedgerOutcome {
    return cancelOf({
      ...this.cancelArgs(),
      state: this.window(args.key),
      key: args.key,
      epoch: args.epoch,
    })
  }

  cancelScope(args: { scope: string; epoch: number }): Promise<ScopeCancelOutcome> {
    return this.scopes.cancel({
      ...this.cancelArgs(),
      state: this.window(),
      scope: args.scope,
      epoch: args.epoch,
    })
  }

  detachOwner(args: { owner: object }): void {
    for (const call of this.calls.values()) call.output.detach({ owner: args.owner })
  }

  abortAll(): void {
    abortAllOf({ calls: this.calls.values() })
  }

  private async withPending(args: CallRunArgs & { arrival: number }): Promise<LedgerOutcome> {
    this.pending.add(args.key)
    try {
      return await this.runWithin(args)
    } finally {
      this.pending.delete(args.key)
    }
  }

  private async runWithin(args: CallRunArgs & { arrival: number }): Promise<LedgerOutcome> {
    this.sweepIfDue()
    const stepped = stepCalls({
      state: this.window(args.key),
      input: { type: 'run', key: args.key, dispatched: true, epoch: args.epoch },
    })
    if (stepped.effects.errors.includes(ECallError.StaleEpoch)) return staleEpoch(args.epoch)
    const readOnly = isReadOnlyOp(args.op.op)
    if (this.ages.isExpired(args.key) && !readOnly) return this.refuseExpired(args)
    const spawns = stepped.effects.spawned.includes(args.key)
    if (spawns) {
      let stored: CallJournal | undefined
      try {
        stored = await this.readStored(args.key)
      } catch {
        return refused({
          errorKind: EDaemonErrorKind.Internal,
          message: `the journal of ${args.key} could not be read`,
        })
      }
      if (readOnly && stored?.state === ECallJournalState.Running) stored = undefined
      if (this.epoch > args.epoch) return staleEpoch(args.epoch)
      if (stored !== undefined) {
        this.commit(stepped, args.key)
        return await adoptCall(this.liveCalls(), { ...args, stored })
      }
      const handler = this.args.ops.get(args.op.op)
      if (handler === undefined) {
        return refused({
          errorKind: EDaemonErrorKind.InvalidFrame,
          message: `this daemon has no ${args.op.op} op`,
        })
      }
      this.commit(stepped, args.key)
      const started = await spawnCall(this.liveCalls(), { ...args, handler })
      if (!started.ok) return started
    }
    const call = this.calls.get(args.key)
    if (call === undefined) return unknownKey(args.key)
    args.onReply(spawns || this.isRunning(args.key) ? ERunState.Running : ERunState.Done)
    call.output.attach({ owner: args.owner, sink: args.sink, fromOffset: args.fromOffset })
    return { ok: true }
  }

  private liveCalls(): LiveCallPort {
    return {
      store: this.store,
      lock: this.lock,
      calls: this.calls,
      ops: this.args.ops,
      arrivals: this.arrivals,
      epoch: () => this.epoch,
      window: (key) => this.window(key),
      commit: (stepped, key) => this.commit(stepped, key),
      publish: (event) => this.args.publish(event),
      onRunning: (promise) => this.args.onRunning(promise),
      onFault: (args) => this.args.onFault(args),
      onRunningSpawned: (event) => {
        this.runs += 1
        this.scopes.track({ key: event.key, running: event.running })
      },
      settle: (args) => this.settle(args),
      discard: (key) => this.discard(key),
    }
  }

  private settle(args: { key: string; call: LiveCall; result: CallResult }): void {
    const stepped = stepCalls({
      state: this.window(args.key),
      input: { type: 'exit', key: args.key, result: JSON.stringify(args.result) },
    })
    this.commit(stepped, args.key)
    this.ages.remember({ key: args.key, bytes: args.call.output.bytes() })
    this.arrivals.forget(args.key)
    args.call.output.end({ result: args.result })
    this.sweepIfDue()
  }

  private sweepIfDue(): void {
    evictDue({
      ages: this.ages,
      lock: this.lock,
      calls: this.calls,
      states: this.states,
      pending: this.pending,
      store: this.store,
      onFault: (args) => this.args.onFault(args),
    })
  }

  private refuseExpired(args: CallRunArgs): LedgerOutcome {
    args.onReply(ERunState.Done)
    args.sink.result({ result: expiredRecordResult({ key: args.key, op: args.op.op }) })
    return { ok: true }
  }

  private isLive(key: string): boolean {
    return this.states.has(key) || this.pending.has(key)
  }

  private cancelArgs() {
    return { calls: this.calls, arrivals: this.arrivals }
  }

  private window(key?: string | undefined): SteppedCalls {
    return windowOf({ bootId: this.bootId, epoch: this.epoch, states: this.states, key })
  }

  private commit(stepped: SteppedCall, key: string): void {
    const next = stepped.state.calls[key]
    if (next === undefined) this.states.delete(key)
    else this.states.set(key, next)
  }

  private isRunning(key: string): boolean {
    return this.states.get(key) === ECallState.Running
  }

  private readStored(key: string): Promise<CallJournal | undefined> {
    return readJournal({ store: this.store, key, onFault: this.args.onFault })
  }

  private discard(key: string): Promise<void> {
    return discardJournal({ store: this.store, key, onFault: this.args.onFault })
  }
}
