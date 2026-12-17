import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane, emptyDigestTimings } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import {
  chainEvents,
  GENESIS_HASH,
  toRunId,
  toThreadId,
  type LogHead,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import type { StreamServerMessage } from '@dltech/atlas-protocol'

import { startPgChangeFeed, type PgChangeFeed } from '../../bus/pg-change-feed'
import { createFollowSubscriptions, type FollowSubscriptions } from '../follow-port'
import { createSessionStream, type SessionStream } from '../session-stream'
import { systemHostTimers } from '../system-timers'
import { createUserSlots } from '../user-slots'
import { RecordingAnalytics } from './follow-rig'

const testDb = useTestDatabase()

const SESSION = 'projection-session'
const THREAD = 'projection-thread'
const OWNER = 'user-projection'
const AT = '2026-11-02T12:00:00.000Z'
const TITLE = 'Keep metadata'
const PR_REPO = 'acme/projection'
const PR_NUMBER = 7
const RETIRED_FOLD = 'retired'
const FRAME_TIMEOUT_MS = 2_000

const branchesObserved: RecordEventBody = {
  type: 'branches-observed',
  repo: '/work/projection',
  head: 'feat',
  base: 'main',
  branches: [
    { name: 'main', sha: 'a1' },
    { name: 'feat', sha: 'b2' },
  ],
  worktrees: [],
  remotes: [{ name: 'origin', url: 'git@github.com:Acme/Projection.git' }],
}

const isFrameOf = <T extends StreamServerMessage['type']>(
  frame: StreamServerMessage,
  type: T,
): frame is Extract<StreamServerMessage, { type: T }> => frame.type === type

const rejectAfter = (ms: number): Promise<never> =>
  Bun.sleep(ms).then(() => {
    throw new Error(`timed out after ${ms} ms waiting for a stream frame`)
  })

class Frames {
  constructor(private readonly frames: AsyncGenerator<StreamServerMessage>) {}

  async nextFrame(): Promise<StreamServerMessage> {
    const step = await Promise.race([this.frames.next(), rejectAfter(FRAME_TIMEOUT_MS)])
    if (step.done === true) throw new Error('the stream ended')
    return step.value
  }

  async frameOf<T extends StreamServerMessage['type']>(
    type: T,
    matches: (frame: Extract<StreamServerMessage, { type: T }>) => boolean = () => true,
  ): Promise<Extract<StreamServerMessage, { type: T }>> {
    for (;;) {
      const frame = await this.nextFrame()
      if (isFrameOf(frame, type) && matches(frame)) return frame
    }
  }

  close(): void {
    void this.frames.return(undefined)
  }
}

const seedProjectionPullRequest = async (): Promise<void> => {
  await testDb().pool.query(
    `INSERT INTO "public"."GithubPrState" ("repoFullName", "prNumber", "title", "url", "state",
       "headBranch", "headRepoFullName", "headSha", "checksRunning", "checksPassed",
       "checksFailed", "checksExpected", "mergeable", "updatedAt")
     VALUES ($1, $2, $3, 'https://github.com/Acme/Projection/pull/7', 'open',
       'feat', $1, 'b2', 0, 2, 0, 0, true, $4)`,
    [PR_REPO, PR_NUMBER, TITLE, AT],
  )
}

describe('sessions subscription during a projection rebuild', () => {
  let store: PostgresControlStore
  let plane: ControlPlane
  let feed: PgChangeFeed
  let follow: FollowSubscriptions
  let stream: SessionStream
  let analytics: RecordingAnalytics
  let epoch = 0
  let head: LogHead = { seq: 0, hash: GENESIS_HASH }
  let frames: Frames | undefined

  const append = async (bodies: readonly RecordEventBody[]): Promise<void> => {
    const events = chainEvents({
      threadId: toThreadId(THREAD),
      runId: toRunId('run-1'),
      epoch,
      at: AT,
      bodies,
      from: head,
    })
    const outcome = await plane.append({ threadId: THREAD, epoch, events })
    if (!outcome.ok) throw new Error('append refused')
    head = outcome.head
  }

  beforeEach(async () => {
    store = new PostgresControlStore(testDb().db)
    plane = new ControlPlane({ store })
    const gapped = new Promise<void>((resolve) => {
      feed = startPgChangeFeed({ url: testDb().url })
      const off = feed.onGap(() => {
        off()
        resolve()
      })
    })
    await gapped
    analytics = new RecordingAnalytics()
    follow = createFollowSubscriptions({
      plane,
      feed,
      timers: systemHostTimers,
      log: undefined,
      analytics,
    })
    stream = createSessionStream({
      users: createUserSlots({ limit: 20 }),
      timers: systemHostTimers,
      eventTypes: [],
      log: undefined,
    })
    stream.start({ subscriptions: follow })
    await plane.createSession({
      sessionId: SESSION,
      userId: OWNER,
      projectId: null,
      mainThreadId: THREAD,
    })
    epoch = (await plane.grant({ sessionId: SESSION, hostId: 1 })).epoch
    head = await plane.head({ threadId: THREAD })
  })

  afterEach(async () => {
    frames?.close()
    stream.stop()
    await follow.close()
    await feed.close()
  })

  it('keeps status, branch and PR in the snapshot while a retired fold catches up', async () => {
    await seedProjectionPullRequest()
    await append([branchesObserved])
    const stored = await store.transact((tx) => tx.readSessionView(SESSION))
    if (stored === undefined) throw new Error('missing the seeded session view')
    await store.transact((tx) => tx.writeSessionView({ ...stored, foldKey: RETIRED_FOLD }))

    frames = new Frames(stream.list({ userId: OWNER }))
    expect((await frames.nextFrame()).type).toBe('ready')
    const snapshot = await frames.frameOf('snapshot')

    expect(snapshot.rows.find((row) => row.sessionId === SESSION)).toMatchObject({
      sessionId: SESSION,
      status: { state: expect.any(String) },
      primaryBranch: 'feat',
      pullRequest: { number: PR_NUMBER, state: 'open', checks: { passed: 2 } },
    })
    expect(analytics.eventsOf('sessions_list_timed')[0]?.properties.stale_rows).toBe(1)

    await plane.viewCatchUpIdle()
    const timings = emptyDigestTimings()
    const [caughtUp] = await plane.listSessionDigests({
      userId: OWNER,
      limit: 10,
      withView: true,
      timings,
    })
    expect(timings.staleRows).toBe(0)
    expect(caughtUp?.view?.primaryBranch).toBe('feat')
    expect(caughtUp?.view?.pullRequest?.number).toBe(PR_NUMBER)
    expect(caughtUp?.view?.status.state).toBeString()

    await plane.renameSession({ sessionId: SESSION, title: `${TITLE} renamed` })
    const upsert = await frames.frameOf(
      'upsert',
      (frame) => frame.row.sessionId === SESSION && frame.row.title === `${TITLE} renamed`,
    )
    expect(upsert.row).toMatchObject({
      sessionId: SESSION,
      title: `${TITLE} renamed`,
      status: { state: expect.any(String) },
      primaryBranch: 'feat',
      pullRequest: { number: PR_NUMBER, state: 'open', checks: { passed: 2 } },
    })
  })
})
