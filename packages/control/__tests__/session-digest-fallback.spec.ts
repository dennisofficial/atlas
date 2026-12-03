import { describe, expect, it } from 'bun:test'

import { chainEvents, toRunId, toThreadId, type RecordEventBody } from '@dltech/atlas-core'

import { ControlPlane } from '../src'
import type { ControlTx, DigestViewRows, SessionViewRow } from '../src/port'
import { emptyDigestTimings, withDigestViews } from '../src/session-digest-view'
import { InMemoryControlStore } from '../src/testing/memory'

const NOW = '2026-12-01T00:00:00.000Z'
const USER = 'user-a'
const BAD = 'session-unreadable'
const GOOD = 'session-readable'
const STALE_KEY = 'a-fold-key-from-another-deploy'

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

const seeded = async (): Promise<{ store: InMemoryControlStore; plane: ControlPlane }> => {
  const store = new InMemoryControlStore({ clock: () => NOW })
  const plane = new ControlPlane({ store, clock: () => NOW })
  for (const [index, sessionId] of [BAD, GOOD].entries()) {
    const threadId = `${sessionId}-thread`
    await plane.createSession({
      sessionId,
      userId: USER,
      projectId: 'project-1',
      mainThreadId: threadId,
    })
    const lease = await plane.grant({ sessionId, hostId: 10 + index })
    const outcome = await plane.append({
      threadId,
      epoch: lease.epoch,
      events: chainEvents({
        threadId: toThreadId(threadId),
        runId: toRunId('run-1'),
        epoch: lease.epoch,
        at: NOW,
        bodies: [branchesObserved],
        from: await plane.head({ threadId }),
      }),
    })
    if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
  }
  return { store, plane }
}

const stateJsonOf = (view: SessionViewRow, change: Record<string, unknown>): string => {
  const state = JSON.parse(view.state) as Record<string, unknown>
  return JSON.stringify({ ...state, ...change })
}

const digestsWith = async (mutate: (view: SessionViewRow) => SessionViewRow) => {
  const { store, plane } = await seeded()
  await store.transact(async (tx) => {
    const view = await tx.readSessionView(BAD)
    if (view === undefined) throw new Error('no stored view')
    await tx.writeSessionView(mutate(view))
  })
  const digests = await plane.listSessionDigests({ userId: USER, limit: 10, withView: true })
  await plane.viewCatchUpIdle()
  return {
    bad: digests.find((digest) => digest.sessionId === BAD),
    good: digests.find((digest) => digest.sessionId === GOOD),
  }
}

const expectBadNullAndGoodReadable = async (
  mutate: (view: SessionViewRow) => SessionViewRow,
): Promise<void> => {
  const { bad, good } = await digestsWith(mutate)
  expect(bad?.view).toBeNull()
  expect(good?.view?.primaryBranch).toBe('feat')
}

describe('a list with an unreadable stale view', () => {
  it('fails closed on malformed JSON while the other rows keep their views', async () => {
    await expectBadNullAndGoodReadable((view) => ({
      ...view,
      foldKey: STALE_KEY,
      state: '{"at":',
    }))
  })

  it('fails closed when the shallow decode rejects the stored state', async () => {
    await expectBadNullAndGoodReadable((view) => ({
      ...view,
      foldKey: STALE_KEY,
      state: JSON.stringify({ at: view.atSeq }),
    }))
  })

  it('fails closed when nested checkouts cannot convert', async () => {
    await expectBadNullAndGoodReadable((view) => ({
      ...view,
      foldKey: STALE_KEY,
      state: stateJsonOf(view, { checkouts: {} }),
    }))
  })

  it('fails closed when the stored state is not at the recorded sequence', async () => {
    await expectBadNullAndGoodReadable((view) => ({
      ...view,
      foldKey: STALE_KEY,
      state: stateJsonOf(view, { at: view.atSeq + 1 }),
    }))
  })

  it('repairs a view that belongs to another thread from the requested thread log', async () => {
    const { store, plane } = await seeded()
    await store.transact(async (tx) => {
      const view = await tx.readSessionView(BAD)
      if (view === undefined) throw new Error('no stored view')
      await tx.writeSessionView({ ...view, threadId: `${GOOD}-thread` })
    })
    const announced = store.changesOf(BAD).length
    const listed = async () => {
      const timings = emptyDigestTimings()
      const digests = await plane.listSessionDigests({
        userId: USER,
        limit: 10,
        withView: true,
        timings,
      })
      return { digests, staleRows: timings.staleRows }
    }

    const first = await listed()
    expect(first.digests.find((row) => row.sessionId === BAD)?.view).toBeNull()
    expect(first.staleRows).toBe(1)

    await plane.viewCatchUpIdle()
    expect(store.changesOf(BAD)).toHaveLength(announced + 1)

    const second = await listed()
    const bad = second.digests.find((row) => row.sessionId === BAD)
    const good = second.digests.find((row) => row.sessionId === GOOD)
    expect(bad?.view?.primaryBranch).toBe('feat')
    expect(bad?.view?.status).toEqual(good?.view?.status)
    expect(second.staleRows).toBe(0)
    const stored = await store.transact((tx) => tx.readSessionView(BAD))
    expect(stored?.threadId).toBe(`${BAD}-thread`)

    await listed()
    await plane.viewCatchUpIdle()
    expect(store.changesOf(BAD)).toHaveLength(announced + 1)
  })

  it('does not render a retained view when its main thread is missing', async () => {
    const { store } = await seeded()
    const read = await store.transact(async (tx) =>
      withDigestViews({
        tx: new Proxy(tx, {
          get(target, property) {
            if (property === 'readDigestViews') {
              return async (
                params: Parameters<ControlTx['readDigestViews']>[0],
              ): Promise<DigestViewRows> => {
                const read = await target.readDigestViews(params)
                return {
                  ...read,
                  threads: read.threads.filter((row) => row.threadId !== `${BAD}-thread`),
                }
              }
            }
            const value = Reflect.get(target, property, target)
            return typeof value === 'function' ? value.bind(target) : value
          },
        }),
        rows: (await tx.listSessionDigests({ userId: USER, limit: 10 })).rows,
        now: NOW,
        withView: true,
      }),
    )
    expect(read.digests.find((row) => row.sessionId === BAD)?.view).toBeNull()
    expect(read.digests.find((row) => row.sessionId === GOOD)?.view?.primaryBranch).toBe('feat')
  })
})
