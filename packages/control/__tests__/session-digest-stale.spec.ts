import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  ESessionStatus,
  ETurnCause,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { ControlPlane } from '../src'
import { emptyDigestTimings, type DigestTimings } from '../src/session-digest-view'
import { InMemoryControlStore } from '../src/testing/memory'

const NOW = '2026-12-01T00:00:00.000Z'
const USER = 'user-a'
const STALE_KEY = 'a-fold-key-from-another-deploy'
const SESSIONS = 40
const TURNS = 200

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

const prState = {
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

const bodiesOf = (): RecordEventBody[] => [
  branchesObserved,
  ...Array.from(
    { length: TURNS },
    (_, turn): RecordEventBody => ({
      type: 'turn-started',
      turnId: `turn-${turn}`,
      cause: ETurnCause.Input,
    }),
  ),
]

const seededPlane = async (): Promise<{
  plane: ControlPlane
  store: InMemoryControlStore
  sessionIds: string[]
}> => {
  const store = new InMemoryControlStore({ clock: () => NOW })
  const plane = new ControlPlane({ store, clock: () => NOW })
  const sessionIds: string[] = []
  store.setPrState(prState)
  for (let index = 0; index < SESSIONS; index += 1) {
    const sessionId = `cold-${index}`
    const threadId = `${sessionId}-thread`
    sessionIds.push(sessionId)
    await plane.createSession({
      sessionId,
      userId: USER,
      projectId: 'project-1',
      mainThreadId: threadId,
    })
    const lease = await plane.grant({ sessionId, hostId: 100 + index })
    store.markHostPresent(100 + index)
    const bodies = bodiesOf()
    for (let page = 0; page < bodies.length; page += 50) {
      const outcome = await plane.append({
        threadId,
        epoch: lease.epoch,
        events: chainEvents({
          threadId: toThreadId(threadId),
          runId: toRunId('run-1'),
          epoch: lease.epoch,
          at: NOW,
          bodies: bodies.slice(page, page + 50),
          from: await plane.head({ threadId }),
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
    }
  }
  await store.transact(async (tx) => {
    for (const sessionId of sessionIds) {
      const view = await tx.readSessionView(sessionId)
      if (view === undefined) throw new Error(`no view for ${sessionId}`)
      await tx.writeSessionView({ ...view, foldKey: STALE_KEY })
    }
  })
  return { plane, store, sessionIds }
}

describe('a list whose every stored view is stale', () => {
  it('answers at once with the last readable view and catches every session up afterwards', async () => {
    const { plane, store, sessionIds } = await seededPlane()
    const list = (timings?: DigestTimings) =>
      plane.listSessionDigests({
        userId: USER,
        limit: 100,
        withView: true,
        ...(timings === undefined ? {} : { timings }),
      })

    const timings = emptyDigestTimings()
    const digests = await list(timings)
    expect(digests).toHaveLength(SESSIONS)
    expect(digests.filter((digest) => digest.view === null)).toHaveLength(0)
    for (const digest of digests) {
      expect(digest.view?.status.state).toBe(ESessionStatus.Thinking)
      expect(digest.view?.primaryBranch).toBe('feat')
      expect(digest.view?.pullRequest).toMatchObject({
        repo: 'acme/app',
        number: 7,
        state: 'open',
      })
    }
    expect(timings.staleRows).toBe(SESSIONS)

    await plane.viewCatchUpIdle()
    const repaired = emptyDigestTimings()
    const caughtUp = await list(repaired)
    expect(caughtUp.every((digest) => digest.view !== null)).toBe(true)
    expect(repaired.staleRows).toBe(0)
    const keys = await store.transact(async (tx) =>
      (await tx.readSessionViews(sessionIds)).map((view) => view.foldKey),
    )
    expect(keys.every((key) => key !== STALE_KEY)).toBe(true)
  })
})
