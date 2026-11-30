import {
  MIN_CHECKPOINT_EVENTS,
  chainHash,
  childSummaryOf,
  encodeHostState,
  foldHostState,
  initialHostState,
  toThreadId,
  type HostState,
  type PluginViewFold,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import { RecordCache } from '@dltech/atlas-host'

import { hostFoldVersionOf } from '../../src/agent/host-fold-version'

export type CheckpointSeed =
  | { kind: 'none' }
  | { kind: 'fresh' }
  | { kind: 'stale'; behind: number }

export const checkpointSeedOf = (value: string): CheckpointSeed => {
  if (value === 'none' || value === 'fresh') return { kind: value }
  const behind = Number(value.startsWith('stale:') ? value.slice('stale:'.length) : Number.NaN)
  if (!Number.isInteger(behind) || behind < 0) throw new Error(`unknown --checkpoint ${value}`)
  return { kind: 'stale', behind }
}

const stateAt = async (args: {
  plane: ControlPlane
  threadId: string
  cache: RecordCache
  atSeq: number
  views: readonly PluginViewFold[]
}): Promise<HostState> => {
  if (args.atSeq === args.cache.currentHead().seq) return args.cache.hostState()
  const page = await args.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1000,
    visible: false,
  })
  const events = [...page.events]
  let next = page.next
  while (next !== undefined) {
    const more = await args.plane.readEvents({
      threadId: args.threadId,
      afterSeq: next,
      limit: 1000,
      visible: false,
    })
    events.push(...more.events)
    next = more.next
  }
  const prefix = events.filter((event) => event.seq <= args.atSeq)
  await args.cache.resolveBlobsOf(prefix)
  return foldHostState({
    state: { ...initialHostState, threadId: toThreadId(args.threadId) },
    events: prefix.map((event) => args.cache.resolvedEvent(event)),
    views: args.views,
  })
}

const seedThread = async (args: {
  plane: ControlPlane
  threadId: string
  behind: number
  views: readonly PluginViewFold[]
}): Promise<void> => {
  const cache = await RecordCache.load({
    plane: args.plane,
    threadId: toThreadId(args.threadId),
    windowed: false,
    views: args.views,
    foldVersion: hostFoldVersionOf(args.views),
  })
  const head = cache.currentHead()
  const atSeq = head.seq - args.behind
  if (atSeq < (args.behind === 0 ? 1 : MIN_CHECKPOINT_EVENTS)) return
  const state = await stateAt({ ...args, cache, atSeq })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error(`the state of ${args.threadId} is oversize`)
  const at = (
    await args.plane.readEvents({
      threadId: args.threadId,
      afterSeq: atSeq - 1,
      limit: 1,
      visible: false,
    })
  ).events[0]
  if (at === undefined) throw new Error(`no event at ${atSeq}`)
  const written = await args.plane.writeCheckpoint({
    threadId: args.threadId,
    atSeq,
    headHash: chainHash(at),
    foldVersion: hostFoldVersionOf(args.views),
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    ...childSummaryOf(state),
    epoch: 0,
  })
  if (!written.written) throw new Error(`the checkpoint of ${args.threadId} was refused`)
}

export const seedCheckpoints = async (args: {
  plane: ControlPlane
  threadIds: readonly string[]
  seed: CheckpointSeed
  views: readonly PluginViewFold[]
}): Promise<void> => {
  if (args.seed.kind === 'none') return
  const behind = args.seed.kind === 'stale' ? args.seed.behind : 0
  for (const threadId of args.threadIds) {
    await seedThread({ plane: args.plane, threadId, behind, views: args.views })
  }
}
