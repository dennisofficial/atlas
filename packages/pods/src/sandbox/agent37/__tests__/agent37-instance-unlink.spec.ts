import { describe, expect, it } from 'bun:test'
import { PG_CHANGE_CHANNEL } from '@dltech/atlas-protocol'
import type { Db } from '@dltech/atlas-db'

import { agent37InstanceIdsOf, unlinkAgent37Instance } from '../agent37-instance-store'
import { fakeInstanceDb, instanceRowOf, type Announcement } from './agent37-instance-store.fixture'

const linkedRow = () =>
  instanceRowOf({
    sandboxInstanceId: 'i-old',
    sandboxStatus: 'waking',
    sandboxStatusAt: new Date('2026-12-08T10:00:00.000Z'),
    sandboxStatusReason: 'The operation timed out before the instance was ready.',
  })

describe('unlinkAgent37Instance', () => {
  it('clears the link and the status of the retired instance and announces the row', async () => {
    const row = linkedRow()
    const announcements: Announcement[] = []
    const db: Db = fakeInstanceDb({ rows: [row], announcements })

    const unlinked = await unlinkAgent37Instance({
      db,
      podSessionId: 'session-1',
      instanceId: 'i-old',
    })

    expect(unlinked).toBe(true)
    expect(row).toMatchObject({
      sandboxInstanceId: null,
      sandboxStatus: null,
      sandboxStatusAt: null,
      sandboxStatusReason: null,
    })
    expect(row.contextRestorePendingAt).toBeInstanceOf(Date)
    expect(announcements).toEqual([
      { channel: PG_CHANGE_CHANNEL, payload: JSON.stringify({ sessionId: 'session-1' }) },
    ])
  })

  it('marks every session placed on the pod for a context restore, archived ones included', async () => {
    const owner = linkedRow()
    const peer = instanceRowOf({ id: 'session-2', podSessionId: 'session-1' })
    const archivedPeer = instanceRowOf({ id: 'session-3', podSessionId: 'session-1' })
    const stranger = instanceRowOf({ id: 'session-4', podSessionId: 'session-9' })

    await unlinkAgent37Instance({
      db: fakeInstanceDb({ rows: [owner, peer, archivedPeer, stranger] }),
      podSessionId: 'session-1',
      instanceId: 'i-old',
    })

    expect(owner.contextRestorePendingAt).toBeInstanceOf(Date)
    expect(peer.contextRestorePendingAt).toBeInstanceOf(Date)
    expect(archivedPeer.contextRestorePendingAt).toBeInstanceOf(Date)
    expect(stranger.contextRestorePendingAt).toBeUndefined()
  })

  it('marks no peer when the row already links a newer instance', async () => {
    const owner = instanceRowOf({ sandboxInstanceId: 'i-new' })
    const peer = instanceRowOf({ id: 'session-2', podSessionId: 'session-1' })

    await unlinkAgent37Instance({
      db: fakeInstanceDb({ rows: [owner, peer] }),
      podSessionId: 'session-1',
      instanceId: 'i-old',
    })

    expect(peer.contextRestorePendingAt).toBeUndefined()
  })

  it('leaves a row that already links a newer instance', async () => {
    const row = instanceRowOf({ sandboxInstanceId: 'i-new', sandboxStatus: 'running' })
    const announcements: Announcement[] = []

    const unlinked = await unlinkAgent37Instance({
      db: fakeInstanceDb({ rows: [row], announcements }),
      podSessionId: 'session-1',
      instanceId: 'i-old',
    })

    expect(unlinked).toBe(false)
    expect(row.sandboxInstanceId).toBe('i-new')
    expect(row.sandboxStatus).toBe('running')
    expect(announcements).toEqual([])
  })

  it('keeps a late status seed of the retired instance off the row', async () => {
    const row = linkedRow()
    const db = fakeInstanceDb({ rows: [row] })
    await unlinkAgent37Instance({ db, podSessionId: 'session-1', instanceId: 'i-old' })

    await agent37InstanceIdsOf(db).seedStatus({
      podSessionId: 'session-1',
      instanceId: 'i-old',
      status: 'failed',
      at: '2026-12-08T10:05:00.000Z',
      reason: 'The operation timed out before the instance was ready.',
    })

    expect(row.sandboxStatus).toBeNull()
    expect(row.sandboxStatusReason).toBeNull()
  })

  it('still seeds the status of the instance the row links', async () => {
    const row = instanceRowOf({ sandboxInstanceId: 'i-new' })

    await agent37InstanceIdsOf(fakeInstanceDb({ rows: [row] })).seedStatus({
      podSessionId: 'session-1',
      instanceId: 'i-new',
      status: 'running',
      at: '2026-12-08T10:05:00.000Z',
    })

    expect(row.sandboxStatus).toBe('running')
  })
})
