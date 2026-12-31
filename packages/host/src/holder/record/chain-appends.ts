import {
  chainEvents,
  chainHash,
  type Event,
  type LogHead,
  type RecordEvent,
} from '@dltech/atlas-core'
import type { BlobWrite } from '@dltech/atlas-control'

import type { AppendOutcome } from './append-lane'
import type { DaemonAck } from './append-retry'
import type { AppendArgs, SessionRecordArgs } from './record-adapter'
import { prepareBatch } from './record-batch'
import type { RecordCache } from './record-cache'
import { hasDaemonDispatchOf } from './record-commit'

type PreparedBatch = Awaited<ReturnType<typeof prepareBatch>>

export type ChainedAppend =
  | { kind: 'chained'; events: readonly RecordEvent[] }
  | { kind: 'held' }
  | { kind: 'failed'; error: unknown }

export type ChainedAppends = {
  perAppend: readonly ChainedAppend[]
  events: RecordEvent[]
  blobs: BlobWrite[]
  resolved: Map<string, unknown>
  ackDaemons: DaemonAck[]
}

export const outcomesOf = (args: {
  perAppend: readonly ChainedAppend[]
  committed: Event[]
}): readonly AppendOutcome[] =>
  args.perAppend.map((chained) => {
    if (chained.kind !== 'chained') return chained
    if (args.perAppend.length === 1) return { kind: 'committed', events: args.committed }
    const seqs = new Set(chained.events.map((event) => event.seq))
    return { kind: 'committed', events: args.committed.filter((event) => seqs.has(event.seq)) }
  })

type Prepared =
  | { kind: 'prepared'; batch: PreparedBatch }
  | Exclude<ChainedAppend, { kind: 'chained' }>

export const chainAppends = async (params: {
  appends: readonly AppendArgs[]
  cache: RecordCache
  args: SessionRecordArgs
  draining: boolean
}): Promise<ChainedAppends> => {
  const { appends, cache, args } = params
  const heldByResize = (append: AppendArgs): boolean =>
    hasDaemonDispatchOf({ drafts: append.drafts, daemonTools: args.daemonTools }) &&
    args.remoteCalls.resizeHeld() !== undefined

  const prepare = async (append: AppendArgs): Promise<Prepared> => {
    if (heldByResize(append)) return { kind: 'held' }
    try {
      const batch = await prepareBatch({
        drafts: append.drafts,
        runId: append.runId,
        cache,
        args,
        draining: params.draining,
      })
      return { kind: 'prepared', batch }
    } catch (error) {
      return { kind: 'failed', error }
    }
  }

  const prepared: { append: AppendArgs; outcome: Prepared }[] = []
  for (const append of appends) prepared.push({ append, outcome: await prepare(append) })

  const chained = {
    events: [] as RecordEvent[],
    blobs: [] as BlobWrite[],
    resolved: new Map<string, unknown>(),
    ackDaemons: [] as DaemonAck[],
  }
  let from: LogHead = cache.currentHead()
  const perAppend = prepared.map(({ append, outcome }): ChainedAppend => {
    if (outcome.kind !== 'prepared') return outcome
    const { batch } = outcome
    if (batch.bodies.length > 0 && heldByResize(append)) return { kind: 'held' }
    const events = chainEvents({
      threadId: append.threadId,
      runId: append.runId,
      epoch: args.epoch,
      bodies: batch.bodies,
      from,
      at: args.nowIso(),
      ...(append.parentRunId === undefined ? {} : { parentRunId: append.parentRunId }),
    })
    const last = events.at(-1)
    if (last !== undefined) from = { seq: last.seq, hash: chainHash(last) }
    chained.events.push(...events)
    chained.blobs.push(...batch.blobs)
    chained.ackDaemons.push(...batch.ackDaemons)
    for (const [hash, value] of batch.resolved) chained.resolved.set(hash, value)
    return { kind: 'chained', events }
  })
  return { ...chained, perAppend }
}
