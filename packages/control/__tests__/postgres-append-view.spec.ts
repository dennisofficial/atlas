import { describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { decodeViewState, encodeViewState } from '../src/session-view-codec'
import {
  createSessionParams,
  HOLDER_HOST,
  mint,
  said,
  SESSION,
  THREAD,
} from '../src/testing/conformance/support'

const CHILD = 'thread-child'

const testDb = useTestDatabase()

const store = (): PostgresControlStore => new PostgresControlStore(testDb().db)

const seed = async (): Promise<{ plane: ControlPlane; epoch: number }> => {
  const plane = new ControlPlane({ store: store() })
  await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: THREAD }))
  const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
  const head = await plane.head({ threadId: THREAD })
  const outcome = await plane.append({
    threadId: THREAD,
    epoch,
    events: mint({ bodies: [said('hello')], epoch, from: head }),
  })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  await plane.createThread({ threadId: CHILD, sessionId: SESSION })
  return { plane, epoch }
}

describe('control append opening reads the session view only for the main thread (postgres)', () => {
  it('opens with the stored view on the main thread and without it on a sub-agent thread', async () => {
    await seed()

    const main = await store().transact((tx) => tx.openAppend(THREAD))
    const child = await store().transact((tx) => tx.openAppend(CHILD))
    const stored = await store().transact((tx) => tx.readSessionView(SESSION))

    expect(main?.view?.state).toBe(stored?.state)
    expect(child).toBeDefined()
    expect(child?.view).toBeUndefined()
    expect(child?.mainThreadId).toBe(THREAD)
    expect(child?.row).toMatchObject({ threadId: CHILD, sessionId: SESSION, headSeq: 0 })
    expect(child?.lease).toEqual(main?.lease)
    expect(child?.lease?.holderHostId).toBe(HOLDER_HOST)
  })

  it('leaves the stored view untouched on a sub-agent append and folds the next main append onto it', async () => {
    const { plane, epoch } = await seed()
    const stored = await store().transact((tx) => tx.readSessionView(SESSION))
    if (stored === undefined) throw new Error('no stored view')
    const state = decodeViewState(stored.state)
    if (state === undefined) throw new Error('undecodable view')
    const seeded = {
      ...stored,
      state: encodeViewState({ ...state, pluginViews: { sentinel: 'kept' } }),
    }
    await store().transact((tx) => tx.writeSessionView(seeded))

    const childAppend = await plane.append({
      threadId: CHILD,
      epoch,
      events: mint({ bodies: [said('child')], epoch, threadId: CHILD }),
    })
    expect(childAppend.ok).toBe(true)
    expect(await store().transact((tx) => tx.readSessionView(SESSION))).toEqual(seeded)

    const head = await plane.head({ threadId: THREAD })
    const mainAppend = await plane.append({
      threadId: THREAD,
      epoch,
      events: mint({ bodies: [said('main')], epoch, from: head }),
    })
    expect(mainAppend.ok).toBe(true)
    const folded = await store().transact((tx) => tx.readSessionView(SESSION))
    expect(folded?.atSeq).toBe(2)
    expect(decodeViewState(folded?.state ?? '')?.pluginViews.sentinel).toBe('kept')
  })
})
