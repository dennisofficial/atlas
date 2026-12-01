import { describe, expect, it } from 'bun:test'
import {
  chainEvents,
  chainHash,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane } from '../src'
import type { ControlStorePort, ControlTx, PrStateRow, ThreadRow } from '../src/port'
import { emptyDigestTimings } from '../src/session-digest-view'
import { ensureSessionViewIn } from '../src/session-view-ops'
import { toStoredEvent } from '../src/stored-event'
import { InMemoryControlStore } from '../src/testing/memory'

const NOW = '2026-12-01T00:00:00.000Z'
const USER = 'user-a'
const SESSION = 'session-race'
const THREAD = 'thread-race'

const said = (text: string): RecordEventBody => ({ type: 'user-said', text })

const branchesObserved: RecordEventBody = {
  type: 'branches-observed',
  repo: '/work/app',
  head: 'feat',
  base: 'main',
  branches: [
    { name: 'main', sha: 'a1' },
    { name: 'feat', sha: 'b2' },
  ],
  worktrees: [],
  remotes: [{ name: 'origin', url: 'git@github.com:Acme/App.git' }],
}

const prState: PrStateRow = {
  repo: 'acme/app',
  number: 7,
  title: 'PR 7',
  state: 'open',
  headSha: 'b2',
  checksRunning: 0,
  checksPassed: 2,
  checksFailed: 0,
  checksExpected: 0,
  mergeQueued: false,
  autoMerge: false,
  mergeable: true,
  updatedAt: NOW,
  closedAt: null,
  mergedAt: null,
  headRepoFullName: 'acme/app',
  headBranch: 'feat',
}

type Seeded = { store: InMemoryControlStore; plane: ControlPlane; epoch: number }

const append = async (args: {
  plane: ControlPlane
  epoch: number
  bodies: readonly RecordEventBody[]
}): Promise<void> => {
  const head = await args.plane.head({ threadId: THREAD })
  const events = chainEvents({
    threadId: toThreadId(THREAD),
    runId: toRunId('run-1'),
    epoch: args.epoch,
    at: NOW,
    bodies: args.bodies,
    from: head,
  })
  const outcome = await args.plane.append({ threadId: THREAD, epoch: args.epoch, events })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
}

const seeded = async (): Promise<Seeded> => {
  const store = new InMemoryControlStore({ clock: () => NOW })
  const plane = new ControlPlane({ store, clock: () => NOW })
  await plane.createSession({
    sessionId: SESSION,
    userId: USER,
    projectId: 'project-1',
    mainThreadId: THREAD,
  })
  const lease = await plane.grant({ sessionId: SESSION, hostId: 1 })
  store.setPrState(prState)
  await append({ plane, epoch: lease.epoch, bodies: [said('a'), branchesObserved] })
  return { store, plane, epoch: lease.epoch }
}

const appendBehindView = async (args: Seeded): Promise<void> => {
  const head = await args.plane.head({ threadId: THREAD })
  const events = chainEvents({
    threadId: toThreadId(THREAD),
    runId: toRunId('run-1'),
    epoch: args.epoch,
    at: NOW,
    bodies: [said('b')],
    from: head,
  })
  const last = events[events.length - 1]
  if (last === undefined) throw new Error('no events to insert')
  await args.store.transact(async (tx) => {
    const row = await tx.lockThread(THREAD)
    if (row === undefined) throw new Error('missing thread')
    await tx.insertEvents(events.map((event) => toStoredEvent({ event, hash: chainHash(event) })))
    await tx.writeThreadHead({
      threadId: THREAD,
      expectedHeadSeq: row.headSeq,
      headSeq: last.seq,
      headHash: chainHash(last),
      visibility: row.visibility,
    })
  })
}

const tracedTxOf = (tx: ControlTx, calls: string[]): ControlTx =>
  new Proxy(tx, {
    get(target, property) {
      const value = Reflect.get(target, property, target)
      if (typeof value !== 'function') return value
      return (...callArgs: unknown[]) => {
        calls.push(String(property))
        return Reflect.apply(value, target, callArgs)
      }
    },
  })

const withEarlierThreads = (args: {
  store: ControlStorePort
  rows: readonly ThreadRow[]
}): { store: ControlStorePort; calls: string[] } => {
  const calls: string[] = []
  const store = new Proxy(args.store, {
    get(target, property) {
      if (property === 'transact') {
        return <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> =>
          target.transact((tx) =>
            work(
              new Proxy(tracedTxOf(tx, calls), {
                get(inner, innerProperty) {
                  if (innerProperty === 'readThreads') return () => Promise.resolve([...args.rows])
                  return Reflect.get(inner, innerProperty, inner)
                },
              }),
            ),
          )
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return { store, calls }
}

const digestOf = async (args: {
  store: ControlStorePort
  timings?: ReturnType<typeof emptyDigestTimings> | undefined
}) => {
  const plane = new ControlPlane({ store: args.store, clock: () => NOW })
  const [digest] = await plane.listSessionDigests({
    userId: USER,
    limit: 10,
    withView: true,
    ...(args.timings === undefined ? {} : { timings: args.timings }),
  })
  return { plane, digest }
}

describe('a list that reads a thread head behind the stored view', () => {
  it('serves the newer view and queues no catch-up', async () => {
    const seededPlane = await seeded()
    const earlier = await seededPlane.store.transact((tx) => tx.readThreads([THREAD]))
    await append({ plane: seededPlane.plane, epoch: seededPlane.epoch, bodies: [said('b')] })
    const { digest: expected } = await digestOf({ store: seededPlane.store })

    const raced = withEarlierThreads({ store: seededPlane.store, rows: earlier })
    const timings = emptyDigestTimings()
    const { plane, digest } = await digestOf({ store: raced.store, timings })

    expect(digest?.view).not.toBeNull()
    expect(digest?.view).toEqual(expected?.view)
    expect(digest?.view?.primaryBranch).toBe('feat')
    expect(digest?.view?.pullRequest).toMatchObject({ number: 7, state: 'open' })
    expect(timings.staleRows).toBe(0)

    await plane.viewCatchUpIdle()
    expect(raced.calls).not.toContain('lockThread')
    expect(raced.calls).not.toContain('writeSessionView')
  })

  it('serves the newer view when the thread head read as zero', async () => {
    const seededPlane = await seeded()
    const earlier = await seededPlane.store.transact((tx) => tx.readThreads([THREAD]))
    await append({ plane: seededPlane.plane, epoch: seededPlane.epoch, bodies: [said('b')] })
    const { digest: expected } = await digestOf({ store: seededPlane.store })

    const zeroHead = earlier.map((row) => ({ ...row, headSeq: 0 }))
    const raced = withEarlierThreads({ store: seededPlane.store, rows: zeroHead })
    const timings = emptyDigestTimings()
    const { plane, digest } = await digestOf({ store: raced.store, timings })

    expect(digest?.view).toEqual(expected?.view)
    expect(digest?.view?.primaryBranch).toBe('feat')
    expect(timings.staleRows).toBe(0)

    await plane.viewCatchUpIdle()
    expect(raced.calls).not.toContain('lockThread')
  })
})

describe('a catch-up whose view another writer already completed', () => {
  it('announces the repair once without rewriting the view or appending events', async () => {
    const seededPlane = await seeded()
    await appendBehindView(seededPlane)
    const transactions: string[][] = []
    let opened = 0
    const store = new Proxy(seededPlane.store, {
      get(target, property) {
        if (property === 'transact') {
          return async <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> => {
            opened += 1
            if (opened === 2) {
              await target.transact((tx) =>
                ensureSessionViewIn({ tx, sessionId: SESSION, threadId: THREAD }),
              )
            }
            const calls: string[] = []
            transactions.push(calls)
            return target.transact((tx) => work(tracedTxOf(tx, calls)))
          }
        }
        const value = Reflect.get(target, property, target)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const plane = new ControlPlane({ store, clock: () => NOW })
    const before = seededPlane.store.changesOf(SESSION).length

    const [listed] = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
    expect(listed?.view?.primaryBranch).toBe('feat')
    await plane.viewCatchUpIdle()

    expect(seededPlane.store.changesOf(SESSION).length).toBe(before + 1)
    const catchUp = transactions[1] ?? []
    expect(catchUp).toContain('lockThread')
    expect(catchUp).toContain('announce')
    expect(catchUp).not.toContain('writeSessionView')
    expect(catchUp).not.toContain('insertEvents')
    expect(catchUp).not.toContain('writeThreadHead')

    await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
    await plane.viewCatchUpIdle()
    expect(seededPlane.store.changesOf(SESSION).length).toBe(before + 1)
  })
})
