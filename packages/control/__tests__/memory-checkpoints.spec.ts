import { describe, expect, it } from 'bun:test'
import { chainHash, digestOf, toThreadId } from '@dltech/atlas-core'

import { ControlPlane } from '../src/control-plane'
import { InMemoryControlStore } from '../src/testing/memory'
import { mint, said, SESSION, THREAD, T0 } from '../src/testing/conformance/support'

const CHILD = toThreadId('thread-child')
const STALE = 'a'.repeat(64)
const CURRENT = 'b'.repeat(64)

const sealed = async () => {
  let now = T0
  const store = new InMemoryControlStore({ clock: () => now })
  const plane = new ControlPlane({ store, clock: () => now })
  await plane.createSession({
    sessionId: SESSION,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: 9001 })
  const events = mint({
    bodies: Array.from({ length: 12 }, (_, index) => said(`m${index}`)),
    epoch: lease.epoch,
  })
  await plane.append({ threadId: THREAD, epoch: lease.epoch, events })
  await plane.createThread({ threadId: CHILD, sessionId: SESSION })
  const childHead = await plane.head({ threadId: CHILD })
  const childEvents = mint({
    bodies: [said('c0')],
    epoch: lease.epoch,
    from: childHead,
    threadId: CHILD,
  })
  const appended = await plane.append({ threadId: CHILD, epoch: lease.epoch, events: childEvents })
  if (!appended.ok) throw new Error('append refused')
  const advance = (ms: number) => {
    now = new Date(Date.parse(now) + ms).toISOString()
  }
  return { plane, epoch: lease.epoch, events, childEvents, advance }
}

const rowOf = (args: {
  events: ReturnType<typeof mint>
  epoch: number
  atSeq: number
  threadId?: string
  foldVersion?: string
}) => {
  const state = JSON.stringify({ at: args.atSeq })
  const event = args.events[args.atSeq - 1]
  if (event === undefined) throw new Error('no such event')
  return {
    threadId: args.threadId ?? THREAD,
    atSeq: args.atSeq,
    headHash: chainHash(event),
    foldVersion: args.foldVersion ?? '1',
    digest: digestOf(state),
    state,
    stateBytes: state.length,
    eventsFolded: args.atSeq,
    pendingInputs: 0,
    owesEnding: false,
    epoch: args.epoch,
  }
}

const rowsOf = async (args: {
  plane: ControlPlane
  threadId: string
  foldVersion: string
}): Promise<number[]> => (await args.plane.readCheckpoints(args)).rows.map((row) => row.atSeq)

describe('thread checkpoints (memory)', () => {
  it('sweeps the aged rows of a fold version no thread writes any more', async () => {
    const run = await sealed()
    await run.plane.writeCheckpoint(
      rowOf({ events: run.events, epoch: run.epoch, atSeq: 6, foldVersion: STALE }),
    )
    run.advance(2 * 60 * 60 * 1000)
    await run.plane.writeCheckpoint(
      rowOf({
        events: run.childEvents,
        epoch: run.epoch,
        atSeq: 1,
        threadId: CHILD,
        foldVersion: CURRENT,
      }),
    )
    expect(await rowsOf({ plane: run.plane, threadId: THREAD, foldVersion: STALE })).toEqual([])
    expect(await rowsOf({ plane: run.plane, threadId: CHILD, foldVersion: CURRENT })).toEqual([1])
  })

  it('keeps a stale-version row younger than the sweep age', async () => {
    const run = await sealed()
    await run.plane.writeCheckpoint(
      rowOf({ events: run.events, epoch: run.epoch, atSeq: 5, foldVersion: STALE }),
    )
    await run.plane.writeCheckpoint(
      rowOf({
        events: run.childEvents,
        epoch: run.epoch,
        atSeq: 1,
        threadId: CHILD,
        foldVersion: CURRENT,
      }),
    )
    expect(await rowsOf({ plane: run.plane, threadId: THREAD, foldVersion: STALE })).toEqual([5])
  })
})
