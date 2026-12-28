import { ECallState } from '@dltech/atlas-core'

import { CALL_RETENTION, type CallRetention } from './call-retention'
import type { CallStore } from './call-store'
import type { KeyLock } from './key-lock'
import type { LiveCall } from './live-call'

const SWEEP_INTERVAL_MS = 60_000
const EXPIRED_KEYS_KEPT = 4_096

const awakeNow = (): number => performance.now()

export type FinishedRecord = { key: string; at: number; bytes: number }

export class CallAges {
  private readonly finished = new Map<string, FinishedRecord>()
  private readonly expired = new Set<string>()
  private readonly retention: CallRetention
  private readonly now: () => number
  private total = 0
  private sweptAt = 0

  constructor(args: { retention?: CallRetention | undefined; now?: (() => number) | undefined }) {
    this.retention = args.retention ?? CALL_RETENTION
    this.now = args.now ?? awakeNow
  }

  size(): number {
    return this.finished.size
  }

  bytes(): number {
    return this.total
  }

  finishedAt(key: string): number | undefined {
    return this.finished.get(key)?.at
  }

  isExpired(key: string): boolean {
    return this.expired.has(key)
  }

  remember(args: { key: string; bytes: number }): void {
    const previous = this.finished.get(args.key)
    if (previous !== undefined) {
      this.finished.delete(args.key)
      this.total -= previous.bytes
    }
    this.finished.set(args.key, { key: args.key, at: this.now(), bytes: args.bytes })
    this.total += args.bytes
  }

  forget(key: string): void {
    const finished = this.finished.get(key)
    if (finished === undefined) return
    this.finished.delete(key)
    this.total -= finished.bytes
  }

  markExpired(key: string): void {
    this.expired.add(key)
    if (this.expired.size <= EXPIRED_KEYS_KEPT) return
    for (const oldest of this.expired) {
      this.expired.delete(oldest)
      return
    }
  }

  due(): readonly FinishedRecord[] {
    const now = this.now()
    const overBudget = this.total > this.retention.maxBytes
    if (!overBudget && now - this.sweptAt < SWEEP_INTERVAL_MS) return []
    this.sweptAt = now
    return this.overdue(now - this.retention.maxAgeMs)
  }

  private overdue(cutoff: number): readonly FinishedRecord[] {
    const due: FinishedRecord[] = []
    let running = this.total
    let index = 0
    for (const finished of this.finished.values()) {
      const tooOld = finished.at < cutoff
      const newest = index === this.finished.size - 1
      if (!tooOld && (running <= this.retention.maxBytes || newest)) break
      due.push(finished)
      running -= finished.bytes
      index += 1
    }
    return due
  }
}

export type EvictArgs = {
  lock: KeyLock
  calls: Map<string, LiveCall>
  states: Map<string, ECallState>
  pending: ReadonlySet<string>
  store: CallStore
  onFault(args: { key: string; error: unknown }): void
}

export const evictDue = (args: EvictArgs & { ages: CallAges }): void => {
  for (const record of args.ages.due()) evictOne(args, record)
}

const evictOne = (args: EvictArgs & { ages: CallAges }, candidate: FinishedRecord): void => {
  const task = async (): Promise<void> => {
    if (args.pending.has(candidate.key)) return
    if (args.ages.finishedAt(candidate.key) !== candidate.at) return
    if (args.states.get(candidate.key) !== ECallState.Done) return
    args.states.delete(candidate.key)
    args.calls.delete(candidate.key)
    args.ages.forget(candidate.key)
    args.ages.markExpired(candidate.key)
    try {
      await args.store.remove({ key: candidate.key })
    } catch (error) {
      args.onFault({ key: candidate.key, error })
    }
  }
  void args.lock
    .run({ key: candidate.key, task })
    .catch((error: unknown) => args.onFault({ key: candidate.key, error }))
}
