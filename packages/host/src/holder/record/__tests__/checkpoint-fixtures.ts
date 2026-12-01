import { ControlPlane } from '@dltech/atlas-control'
import { InMemoryControlStore } from '@dltech/atlas-control/testing'
import {
  chainHash,
  encodeHostState,
  foldHostState,
  foldKeyOf,
  initialHostState,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { AT, SESSION, THREAD, answered, appendTo, said } from './resume-fixtures'

export const NO_VIEWS_KEY = foldKeyOf({ views: [] })

export const openThread = async () => {
  const store = new InMemoryControlStore({ clock: () => AT })
  const plane = new ControlPlane({ store })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: 1 })
  return { plane, store, epoch }
}

const transcript = (count: number): RecordEventBody[] =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? said(`ask ${index}`) : answered(`reply ${index}`),
  )

export const rowOf = (args: {
  events: readonly RecordEvent[]
  atSeq: number
  foldVersion?: string
}) => {
  const upTo = args.events.filter((event) => event.seq <= args.atSeq)
  const state = foldHostState({
    state: { ...initialHostState, threadId: THREAD },
    events: upTo,
  })
  const encoded = encodeHostState(state)
  if ('oversize' in encoded) throw new Error('the test state is oversize')
  const at = upTo[upTo.length - 1] as RecordEvent
  return {
    threadId: THREAD as string,
    atSeq: args.atSeq,
    headHash: chainHash(at) as string,
    foldVersion: args.foldVersion ?? NO_VIEWS_KEY,
    digest: encoded.digest,
    state: encoded.json,
    stateBytes: encoded.bytes,
    eventsFolded: state.eventsFolded,
    pendingInputs: 0,
    owesEnding: false,
    epoch: 1,
  }
}

export const seeded = async (count: number, rowsAt: readonly number[]) => {
  const { plane, store, epoch } = await openThread()
  const { events } = await appendTo({ plane, epoch, bodies: transcript(count) })
  for (const atSeq of rowsAt) await plane.writeCheckpoint(rowOf({ events, atSeq }))
  return { plane, store, epoch, events }
}
