import { beforeEach, describe, expect, it } from 'bun:test'

import { EContextFileKind } from '@dltech/atlas-core'
import { ESessionChangeDomain, type SessionChange } from '@dltech/atlas-protocol'

import { ControlPlane } from '../src/control-plane'
import type { ControlTx, SubscriptionLease, TrackingTarget } from '../src/port'
import { SESSION, T0, THREAD, USER } from '../src/testing/conformance/support'
import { InMemoryControlStore } from '../src/testing/memory'

const LATER = '2026-11-02T13:00:00.000Z'
const LATEST = '2026-11-02T14:00:00.000Z'

const CHECKPOINT = {
  threadId: THREAD,
  atSeq: 1,
  headHash: 'head',
  foldVersion: 'f1',
  digest: 'digest',
  state: '{}',
  stateBytes: 2,
  eventsFolded: 1,
  pendingInputs: 0,
  owesEnding: false,
  epoch: 1,
}

const NOTES = {
  path: 'notes.md',
  digest: 'd1',
  size: 1,
  mime: 'text/markdown',
  kind: EContextFileKind.Text,
  mtimeMs: 1,
}

const CHANGES = {
  checkoutId: 'checkout-1',
  sessionId: SESSION,
  repo: 'acme/app',
  worktreePath: '/work/app',
  base: null,
  fingerprint: 'f',
  updatedAt: 5,
  files: [],
}

describe('memory control tx', () => {
  let store: InMemoryControlStore
  let changes: SessionChange[]

  const inTx = <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> => store.transact(work)

  beforeEach(async () => {
    store = new InMemoryControlStore({ clock: () => T0 })
    await new ControlPlane({ store, clock: () => T0 }).createSession({
      sessionId: SESSION,
      userId: USER,
      projectId: 'project-1',
      mainThreadId: THREAD,
    })
    changes = []
    store.onChange((change) => changes.push(change))
  })

  it('stamps every clock read with the store clock', async () => {
    await inTx(async (tx) => {
      expect(await tx.now()).toBe(T0)
      expect((await tx.listSessionDigests({ userId: USER, limit: 5 })).now).toBe(T0)
      const clocked = await tx.readThreadWithClock(THREAD)
      expect(clocked?.thread.threadId).toBe(THREAD)
      expect(clocked?.now).toBe(T0)
      expect(await tx.readThreadWithClock('missing')).toBeUndefined()

      await tx.upsertCheckpoint(CHECKPOINT)
      expect(await tx.readCheckpointRow(CHECKPOINT)).toEqual({ ...CHECKPOINT, createdAt: T0 })

      await tx.upsertContextFiles({ sessionId: SESSION, files: [NOTES] })
      expect(await tx.contextFileOf({ sessionId: SESSION, path: NOTES.path })).toEqual({
        ...NOTES,
        updatedAt: Date.parse(T0),
      })
    })
  })

  it('announces a worktree change and ages its blobs by the store clock', async () => {
    await inTx(async (tx) => {
      const blobs = [{ hash: 'blob-1', size: 3 }]
      await tx.upsertChanges({ sessionId: SESSION, write: CHANGES, blobs })
      expect(await tx.changeBlobsPresent(['blob-1', 'missing'])).toEqual(new Set(['blob-1']))
      expect(await tx.changeBlobsUnreferenced({ olderThanMs: 1, limit: 5 })).toEqual([])
      expect(await tx.changeBlobsUnreferenced({ olderThanMs: -1, limit: 5 })).toEqual([
        { hash: 'blob-1', size: 3, createdAt: Date.parse(T0) },
      ])
    })
    expect(changes).toEqual([{ sessionId: SESSION, domains: [ESessionChangeDomain.Worktree] }])
  })

  it('announces a sandbox status and its cleared reason only when they change', async () => {
    const status = { sandboxInstanceId: 'box-1', status: 'failed', reason: 'gone', at: LATER }
    const answers = await inTx(async (tx) => {
      await tx.setSandboxInstanceId({ sessionId: SESSION, sandboxInstanceId: 'box-1' })
      return [
        await tx.setSandboxStatus(status),
        await tx.setSandboxStatus(status),
        await tx.setSandboxStatus({ ...status, sandboxInstanceId: 'missing' }),
        await tx.clearSandboxStatusReason({ sessionId: SESSION }),
        await tx.clearSandboxStatusReason({ sessionId: SESSION }),
      ]
    })
    expect(answers).toEqual([true, false, false, true, false])
    expect(changes).toEqual([{ sessionId: SESSION }, { sessionId: SESSION }])
  })

  it('wakes on a pod park and announces each park change once', async () => {
    const wakes = store.wakeCount(SESSION)
    expect(await inTx((tx) => tx.parkPod({ sessionId: SESSION, at: LATER }))).toEqual({
      parkedAt: LATER,
    })
    expect(store.wakeCount(SESSION)).toBe(wakes + 1)
    expect(changes).toHaveLength(1)

    const fail = (parkedAt: string) =>
      inTx((tx) => tx.failPodPark({ sessionId: SESSION, parkedAt, error: 'stuck' }))
    expect(await fail(T0)).toBe(false)
    expect(changes).toHaveLength(1)
    expect(await fail(LATER)).toBe(true)
    expect(changes).toHaveLength(2)

    expect(await inTx((tx) => tx.clearPodPark({ sessionId: SESSION }))).toBe(true)
    expect(await inTx((tx) => tx.clearPodPark({ sessionId: SESSION }))).toBe(false)
    expect(changes).toHaveLength(3)
    expect(store.wakeCount(SESSION)).toBe(wakes + 1)
  })

  it('publishes announcements in order after a commit and none after a rollback', async () => {
    const first = { sessionId: 'a' }
    await inTx(async (tx) => {
      await tx.announce(first)
      await tx.announceAll([{ sessionId: 'b' }, { sessionId: 'c' }])
      expect(changes).toEqual([])
    })
    expect(changes).toEqual([{ sessionId: 'a' }, { sessionId: 'b' }, { sessionId: 'c' }])
    expect(changes[0]).not.toBe(first)

    const refused = inTx(async (tx) => {
      await tx.announce({ sessionId: 'd' })
      await tx.setSessionTitle({ sessionId: SESSION, title: 'lost' })
      throw new Error('refused')
    })
    await expect(refused).rejects.toThrow('refused')
    expect(changes).toHaveLength(3)
    expect((await inTx((tx) => tx.readSession({ sessionId: SESSION })))?.title).not.toBe('lost')
  })

  it('names the owned projects in name order', async () => {
    store.setProject({ projectId: 'p-z', name: 'Zebra', ownerUserId: USER })
    store.setProject({ projectId: 'p-a', name: 'Apple', ownerUserId: USER })
    store.setProject({ projectId: 'p-x', name: 'Other', ownerUserId: 'user-2' })
    await inTx(async (tx) => {
      expect([...(await tx.readOwnedProjects({ userId: USER }))]).toEqual([
        ['p-a', 'Apple'],
        ['p-z', 'Zebra'],
      ])
      expect(await tx.readProjectOwner({ projectId: 'p-x' })).toBe('user-2')
      expect(await tx.readProjectOwner({ projectId: 'missing' })).toBeUndefined()
    })
  })

  it('pins the session model of a known session only', async () => {
    const model = { modelRef: 'openai/gpt-5', modelEffort: 'high', modelFast: true }
    await inTx(async (tx) => {
      expect(await tx.setSessionModel({ sessionId: SESSION, ...model })).toBe(true)
      expect(await tx.setSessionModel({ sessionId: 'missing', ...model })).toBe(false)
      expect(await tx.readSession({ sessionId: SESSION })).toMatchObject(model)
      expect(await tx.lockSession(SESSION)).toMatchObject({ sessionId: SESSION, ...model })
    })
  })

  it('links a blob to the session that references it', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    await inTx(async (tx) => {
      await tx.insertBlobs([{ hash: 'h1', bytes }])
      await tx.insertBlobRefs([{ sessionId: SESSION, hash: 'h1' }])
      expect(await tx.readBlob({ hash: 'h1' })).toEqual({ size: 3, bytes })
      expect(await tx.blobsExist(['h1', 'h2'])).toEqual(new Set(['h1']))
      expect(await tx.blobReferencedBy({ sessionId: SESSION, hash: 'h1' })).toBe(true)
      expect(await tx.blobReferencedBy({ sessionId: 'session-2', hash: 'h1' })).toBe(false)
    })
  })

  it('replaces a subscription lease by key and copies its events', async () => {
    const events = ['ci']
    const lease: SubscriptionLease = {
      userId: USER,
      threadId: THREAD,
      repo: 'acme/app',
      subject: { kind: 'pull-request', number: 7 },
      events,
    }
    await inTx(async (tx) => {
      await tx.upsertSubscriptionLease({ ...lease, expiresAt: LATER })
      await tx.upsertSubscriptionLease({ ...lease, expiresAt: LATEST })
    })
    events.push('review')
    expect(store.subscriptionLeases()).toEqual([{ ...lease, events: ['ci'], expiresAt: LATEST }])
    expect(await inTx((tx) => tx.deleteSubscriptionLease(lease))).toBe(true)
    expect(await inTx((tx) => tx.deleteSubscriptionLease(lease))).toBe(false)
  })

  it('keeps the later deadline of a tracking target, and no deadline over any', async () => {
    const target: TrackingTarget = {
      userId: USER,
      kind: 'pull-request',
      repoFullName: 'acme/app',
      branch: '',
      prNumber: 7,
      liveUntil: LATEST,
    }
    const upsert = async (liveUntil: string | null) => {
      await inTx((tx) => tx.upsertTrackingTarget({ ...target, liveUntil }))
      return store.trackingTargets().map((row) => row.liveUntil)
    }
    expect(await upsert(LATER)).toEqual([LATER])
    expect(await upsert(LATEST)).toEqual([LATEST])
    expect(await upsert(LATER)).toEqual([LATEST])
    expect(await upsert(null)).toEqual([null])
    expect(await upsert(LATEST)).toEqual([null])
  })

  it('replays a completed effect receipt', async () => {
    const key = { threadId: THREAD, stepKey: 'step-1' }
    await inTx(async (tx) => {
      expect(await tx.claimEffectReceipt(key)).toEqual({ kind: 'claimed' })
      expect(await tx.readEffectReceipt(key)).toBeUndefined()
      await tx.completeEffectReceipt({ ...key, result: { ok: 1 } })
      expect(await tx.readEffectReceipt(key)).toEqual({ ok: 1 })
      expect(await tx.claimEffectReceipt(key)).toEqual({ kind: 'replayed', result: { ok: 1 } })
    })
  })
})
