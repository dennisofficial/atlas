import { beforeEach, describe, expect, it } from 'bun:test'
import { chainHash } from '@dltech/atlas-core'

import { emptyDigestTimings } from '../../session-digest-view'
import { toStoredEvent } from '../../stored-event'
import type { ControlStorePort, ControlTx } from '../../port'
import type { ConformanceParams } from './conformance'
import { branches, prStateOf } from './conformance-views.fixture'
import {
  appendBodies,
  createSessionParams,
  makeHarness,
  mint,
  said,
  seedGranted,
  SESSION,
  THREAD,
  type Harness,
} from './support'

type TracedStore = { store: ControlStorePort; transactions: string[][] }

const tracedStoreOf = (args: {
  store: ControlStorePort
  failLockAt?: number | undefined
}): TracedStore => {
  const transactions: string[][] = []
  let locks = 0
  const tracedTx = (tx: ControlTx, calls: string[]): ControlTx =>
    new Proxy(tx, {
      get(target, property) {
        const value = Reflect.get(target, property, target)
        if (typeof value !== 'function') return value
        return (...callArgs: unknown[]) => {
          const name = String(property)
          calls.push(name)
          if (name === 'lockThread') {
            locks += 1
            if (locks === args.failLockAt) throw new Error('lock refused')
          }
          return Reflect.apply(value, target, callArgs)
        }
      },
    })
  const store = new Proxy(args.store, {
    get(target, property) {
      if (property === 'transact') {
        return <T>(work: (tx: ControlTx) => Promise<T>) => {
          const calls: string[] = []
          transactions.push(calls)
          return target.transact((tx) => work(tracedTx(tx, calls)))
        }
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return { store, transactions }
}

export function describeControlPlaneDigests(params: ConformanceParams): void {
  describe(`ControlPlane session digests (${params.name})`, () => {
    let harness: Harness
    let epoch: number

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
    })

    const seedPr = async (row: ReturnType<typeof prStateOf>): Promise<void> => {
      const seed = params.seedPrState
      if (seed === undefined) throw new Error('the harness seeds no pull request state')
      await seed(row)
    }

    const appendBehindTheView = async (): Promise<void> => {
      const head = await harness.plane.head({ threadId: THREAD })
      const events = mint({ bodies: [said('b')], epoch, from: head })
      const last = events[events.length - 1]
      if (last === undefined) throw new Error('no events to insert')
      await params.makeStore().transact(async (tx) => {
        const row = await tx.lockThread(THREAD)
        if (row === undefined) throw new Error('missing main thread')
        await tx.insertEvents(
          events.map((event) => toStoredEvent({ event, hash: chainHash(event) })),
        )
        await tx.writeThreadHead({
          threadId: THREAD,
          expectedHeadSeq: row.headSeq,
          headSeq: last.seq,
          headHash: chainHash(last),
          visibility: row.visibility,
        })
      })
    }

    it('lists digests with the view', async () => {
      await seedPr(prStateOf({ number: 7, state: 'open', updatedAt: '2026-11-02T12:00:00.000Z' }))
      await appendBodies({ harness, epoch, bodies: [said('a'), branches] })
      const [bare] = await harness.plane.listSessionDigests({ userId: 'user-1', limit: 10 })
      expect(bare?.view).toBeNull()
      const [digest] = await harness.plane.listSessionDigests({
        userId: 'user-1',
        limit: 10,
        withView: true,
      })
      expect(digest?.view?.primaryBranch).toBe('feat')
      expect(digest?.view?.pullRequest).toMatchObject({
        repo: 'acme/app',
        number: 7,
        state: 'open',
      })
    })

    it('times the digest phases and counts stale rows', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), branches] })
      await appendBehindTheView()

      const stale = emptyDigestTimings()
      const [digest] = await harness.plane.listSessionDigests({
        userId: 'user-1',
        limit: 10,
        withView: true,
        timings: stale,
      })
      expect(digest?.view?.primaryBranch).toBe('feat')
      expect(stale.staleRows).toBe(1)
      expect(stale.staleMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.digestRowsMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.threadsMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.viewsMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.leasesMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.pullRequestsMs).toBeGreaterThanOrEqual(0)
      expect(stale.phases.rowsMs).toBeGreaterThanOrEqual(0)

      const fresh = emptyDigestTimings()
      await harness.plane.listSessionDigests({
        userId: 'user-1',
        limit: 10,
        withView: true,
        timings: fresh,
      })
      expect(fresh.staleRows).toBe(0)
      expect(fresh.staleMs).toBe(0)
    })

    const currentViewsOf = async (sessionIds: readonly string[]): Promise<Set<string>> =>
      params.makeStore().transact(async (tx) => {
        const views = await tx.readSessionViews(sessionIds)
        const threads = new Map(
          (await tx.readThreads(sessionIds.map((id) => (id === SESSION ? THREAD : `t-${id}`)))).map(
            (row) => [row.threadId, row.headSeq],
          ),
        )
        return new Set(
          views
            .filter((view) => {
              const threadId = view.sessionId === SESSION ? THREAD : `t-${view.sessionId}`
              return threads.get(threadId) === view.atSeq
            })
            .map((view) => view.sessionId),
        )
      })

    const seedUnviewed = async (sessionIds: readonly string[]): Promise<void> => {
      for (const sessionId of sessionIds) {
        await harness.plane.createSession(
          createSessionParams({ sessionId, mainThreadId: `t-${sessionId}` }),
        )
      }
    }

    it('catches stale views up outside the transaction that lists the sessions', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), branches] })
      await appendBehindTheView()
      const traced = tracedStoreOf({ store: params.makeStore() })

      const timings = emptyDigestTimings()
      const [digest] = await makeHarness(traced.store).plane.listSessionDigests({
        userId: 'user-1',
        limit: 10,
        withView: true,
        timings,
      })

      expect(digest?.view?.primaryBranch).toBe('feat')
      expect(timings.staleRows).toBe(1)
      const listing = traced.transactions.filter((calls) => calls.includes('listSessionDigests'))
      expect(listing.length).toBeGreaterThan(0)
      expect(listing.some((calls) => calls.includes('lockThread'))).toBe(false)
      expect(traced.transactions.some((calls) => calls.includes('lockThread'))).toBe(true)
    })

    it('keeps each caught-up view when a later catch-up fails', async () => {
      const sessionIds = [SESSION, 'unviewed-a', 'unviewed-b']
      await seedUnviewed(sessionIds.slice(1))
      const current = await currentViewsOf(sessionIds)
      const stale = sessionIds.filter((id) => !current.has(id))
      expect(stale.length).toBeGreaterThanOrEqual(2)
      const traced = tracedStoreOf({ store: params.makeStore(), failLockAt: 2 })

      await expect(
        makeHarness(traced.store).plane.listSessionDigests({
          userId: 'user-1',
          limit: 10,
          withView: true,
        }),
      ).rejects.toThrow('lock refused')

      const after = await currentViewsOf(sessionIds)
      expect(stale.filter((id) => after.has(id))).toHaveLength(1)
    })
  })
}
