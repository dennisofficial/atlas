import { describe, expect, it } from 'bun:test'

import { useTestDatabase } from '@dltech/atlas-db/testing'

import { ControlPlane } from '../src/control-plane'
import { PostgresControlStore } from '../src/postgres'
import { createSessionParams, T0, USER } from '../src/testing/conformance/support'

const UNPARSEABLE = 'not json'

describe('postgres first message parse', () => {
  const testDb = useTestDatabase()

  const seeded = async (args: { title?: string }) => {
    const plane = new ControlPlane({
      store: new PostgresControlStore(testDb().db),
      clock: () => T0,
    })
    await plane.createSession(
      createSessionParams({ sessionId: 'session', mainThreadId: 'thread', ...args }),
    )
    await plane.post({
      sessionId: 'session',
      kind: 'message',
      payload: JSON.stringify({ text: 'needle', via: 'operator' }),
    })
    await testDb().db.orm.public.InboxEntry.where({ sessionId: 'session' }).updateAndCount({
      payload: UNPARSEABLE,
    })
    return plane
  }

  it('never parses the payload of a titled session', async () => {
    const plane = await seeded({ title: 'Kept' })
    const [digest] = await plane.listSessionDigests({ userId: USER, limit: 10 })
    expect(digest?.firstMessageText).toBeNull()
    expect(digest?.firstMessageAt).toBe(T0)
  })

  it('parses the payload when the text is needed', async () => {
    const plane = await seeded({ title: 'Kept' })
    await expect(
      plane.listSessionDigests({ userId: USER, limit: 10, includeFirstMessageText: true }),
    ).rejects.toThrow()
    await expect(
      plane.listSessionDigests({ userId: USER, limit: 10, search: 'needle' }),
    ).rejects.toThrow()
    await expect(plane.countSessionBuckets({ userId: USER, search: 'needle' })).rejects.toThrow()
  })

  it('never parses a payload to count the buckets without a search', async () => {
    const plane = await seeded({})
    expect(await plane.countSessionBuckets({ userId: USER })).toEqual({ archived: 0 })
  })
})
