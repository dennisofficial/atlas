import type { ControlPlane } from '@dltech/atlas-control'
import {
  chainHash,
  encodeHostState,
  foldHostState,
  foldKeyOf,
  initialHostState,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { THREAD, appendTo, answered, said } from './resume-fixtures'

export const BIG_VALUE = {
  version: '2:20',
  detail: Array.from({ length: 40 }, (_, index) => ({ path: `/files/${index}`, state: 'written' })),
}

export const factOf = (args: { key: string; kind: string; value: unknown }): RecordEventBody => ({
  type: 'fact-recorded',
  ...args,
})

export const checkpointRowOf = (args: { events: readonly RecordEvent[]; atSeq: number }) => {
  const upTo = args.events.filter((event) => event.seq <= args.atSeq)
  const state = foldHostState({ state: { ...initialHostState, threadId: THREAD }, events: upTo })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  const at = upTo[upTo.length - 1] as RecordEvent
  return {
    threadId: THREAD as string,
    atSeq: args.atSeq,
    headHash: chainHash(at) as string,
    foldVersion: foldKeyOf({ views: [] }),
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

export const seedWithBigFact = async (args: {
  plane: ControlPlane
  epoch: number
  facts: readonly { key: string; kind: string; value: unknown }[]
}): Promise<{ events: RecordEvent[] }> => {
  const { events } = await appendTo({
    plane: args.plane,
    epoch: args.epoch,
    bodies: [said('hello'), ...args.facts.map(factOf), answered('hi')],
  })
  await args.plane.writeCheckpoint(checkpointRowOf({ events, atSeq: events.length }))
  return { events }
}
