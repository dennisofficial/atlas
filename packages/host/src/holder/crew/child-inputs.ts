import {
  canonicalJson,
  logPendingInputIdsOfState,
  PENDING_INPUTS_FOLD,
  type HostState,
  type LogHead,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'

import { nativeSha256Hex } from '../record/native-hash'
import { pooledMap } from './pooled-map'

const COUNT_WRITE_CONCURRENCY = 2

const encoder = new TextEncoder()

export type InputCount = {
  threadId: string
  atSeq: number
  headHash: string
  pendingInputs: number
}

export const inputCountsOf = (args: {
  threadId: string
  cache: { hostState(): HostState; currentHead(): LogHead }
}): readonly InputCount[] => {
  const state = args.cache.hostState()
  const head = args.cache.currentHead()
  if (head.seq === 0 || state.atSeq !== head.seq) return []
  const pendingInputs = logPendingInputIdsOfState(state).length
  return [{ threadId: args.threadId, atSeq: head.seq, headHash: head.hash, pendingInputs }]
}

const writeCount = async (args: {
  plane: ControlPlane
  epoch: number
  count: InputCount
}): Promise<void> => {
  const { count } = args
  const state = canonicalJson({ pendingInputs: count.pendingInputs })
  const bytes = encoder.encode(state)
  await args.plane.writeCheckpoint({
    ...count,
    foldVersion: PENDING_INPUTS_FOLD,
    digest: nativeSha256Hex(bytes),
    state,
    stateBytes: bytes.length,
    eventsFolded: count.atSeq,
    owesEnding: false,
    epoch: args.epoch,
  })
}

export const rememberInputCounts = async (args: {
  plane: ControlPlane
  epoch: number
  counts: readonly InputCount[]
  log?: LogPort | undefined
}): Promise<void> => {
  try {
    await pooledMap({
      items: args.counts,
      limit: COUNT_WRITE_CONCURRENCY,
      work: (count) => writeCount({ plane: args.plane, epoch: args.epoch, count }),
    })
  } catch (error) {
    args.log?.warn({
      source: 'holder.crew',
      message: 'storing the waiting input counts of sub-agents failed',
      ...logFieldsOf({ error }),
    })
  }
}
