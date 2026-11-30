import { describe, expect, it } from 'bun:test'
import {
  chainHash,
  encodeHostState,
  foldHostState,
  foldVersionOf,
  initialHostState,
  type PluginViewFold,
  type RecordEvent,
} from '@dltech/atlas-core'

import { ERecordLoadPath } from '../record-load-meter'
import { RecordCache } from '../record-cache'
import { THREAD, answered, appendTo, openThread, said, transcriptOf } from './resume-fixtures'

const typeCounts: PluginViewFold<Readonly<Record<string, number>>> = {
  name: 'type-counts',
  initial: {},
  fold: (state, event) => ({ ...state, [event.type]: (state[event.type] ?? 0) + 1 }),
}

const VIEWS = [typeCounts]

const rowOf = (args: { events: readonly RecordEvent[]; atSeq: number; foldVersion: string }) => {
  const upTo = args.events.filter((event) => event.seq <= args.atSeq)
  const state = foldHostState({
    state: { ...initialHostState, threadId: THREAD },
    events: upTo,
    views: VIEWS,
  })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  return {
    threadId: THREAD as string,
    atSeq: args.atSeq,
    headHash: chainHash(upTo[upTo.length - 1] as RecordEvent) as string,
    foldVersion: args.foldVersion,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

const seeded = async () => {
  const { plane, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies: transcriptOf(60) })
  return { plane, epoch, events }
}

describe('RecordCache with plugin views', () => {
  it('claims the view state of a stored row and folds the suffix on top of it', async () => {
    const { plane, events } = await seeded()
    await plane.writeCheckpoint(
      rowOf({ events, atSeq: 40, foldVersion: foldVersionOf({ views: VIEWS }) }),
    )

    const { cache, report } = await RecordCache.loadMeasured({
      plane,
      threadId: THREAD,
      views: VIEWS,
    })

    expect(report.path).toBe(ERecordLoadPath.Checkpoint)
    expect(report.suffixEvents).toBe(20)
    expect(cache.hostState().pluginViews['type-counts']).toEqual({
      'user-said': 30,
      'assistant-said': 30,
    })
  })

  it('does not read a row folded without the views', async () => {
    const { plane, events } = await seeded()
    await plane.writeCheckpoint(
      rowOf({ events, atSeq: 40, foldVersion: foldVersionOf({ views: [] }) }),
    )

    const { report } = await RecordCache.loadMeasured({ plane, threadId: THREAD, views: VIEWS })

    expect(report.path).toBe(ERecordLoadPath.Cold)
  })

  it('steps the views on every event the cache extends with', async () => {
    const { plane, epoch } = await seeded()
    const cache = await RecordCache.load({ plane, threadId: THREAD, views: VIEWS })
    const { head, events } = await appendTo({
      plane,
      epoch,
      bodies: [said('one more ask'), answered('one more reply')],
    })

    cache.extend({ events, head })

    expect(cache.hostState().pluginViews['type-counts']).toEqual({
      'user-said': 31,
      'assistant-said': 31,
    })
  })
})
