import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogRefusal,
  EBacklogState,
  EClaimEnd,
  ERunFailureKind,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { BacklogInvalidError } from '../../errors'
import { backlogHelpers, SCOPE, sessionActor } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { makeHarness, PROJECT, said, T0, type Harness } from './support'

const turnStarted: RecordEventBody = {
  type: 'turn-started',
  turnId: 'turn-1',
  cause: ETurnCause.Input,
}
const turnEnded = (outcome: ETurnOutcome): RecordEventBody => ({
  type: 'turn-ended',
  turnId: 'turn-1',
  outcome,
  by: ETurnEndedBy.Host,
})
const runFailed = (kind: ERunFailureKind): RecordEventBody => ({
  type: 'run-failed',
  failure: { kind, message: 'boom' },
})

export function describeControlPlaneBacklogClaims(params: ConformanceParams): void {
  describe(`ControlPlane backlog claims (${params.name})`, () => {
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>
    let held: { threadId: string; epoch: number }

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      plane = makeHarness(params.makeStore()).plane
      backlog = backlogHelpers(plane)
      await backlog.add('first')
      held = await backlog.openSession('a')
      await backlog.openSession('b')
      await backlog.claim(1, 'a', ['packages/control'])
    })

    const isHeldBy = async (sessionId: string | null) =>
      expect((await backlog.read(1)).item.sessionId).toBe(sessionId)

    it('refuses a second session and names the holder', async () => {
      const refused = await backlog.claim(1, 'b')
      expect(refused).toMatchObject({
        ok: false,
        refusal: EBacklogRefusal.Held,
        holder: { sessionId: 'a', title: 'Title a' },
      })
      if (refused.ok) throw new Error('expected a refusal')
      expect(refused.message).toContain('session "Title a" (a)')
    })

    it('gives the item to exactly one of many sessions that claim at once', async () => {
      await backlog.add('wanted')
      const sessionIds = Array.from({ length: 8 }, (_, index) => `racer-${index}`)
      for (const sessionId of sessionIds) await backlog.openSession(sessionId)
      const outcomes = await Promise.all(sessionIds.map((id) => backlog.claim(2, id)))
      const winners = outcomes.filter((outcome) => outcome.ok)
      const winner = winners[0]?.item.sessionId
      expect(winners).toHaveLength(1)
      for (const loser of outcomes.filter((outcome) => !outcome.ok)) {
        expect(loser).toMatchObject({
          refusal: EBacklogRefusal.Held,
          holder: { sessionId: winner, title: `Title ${winner}` },
        })
      }
      expect((await backlog.read(2)).item.sessionId).toBe(winner ?? null)
    })

    it('gives overlapping items to one of two sessions that claim at once', async () => {
      await backlog.add('left')
      await backlog.add('right')
      const outcomes = await Promise.all([
        backlog.claim(2, 'a', ['apps/web']),
        backlog.claim(3, 'b', ['apps/web/src']),
      ])
      expect(outcomes.filter((outcome) => outcome.ok)).toHaveLength(1)
      expect(outcomes.find((outcome) => !outcome.ok)).toMatchObject({
        refusal: EBacklogRefusal.Overlap,
      })
    })

    it('numbers items apart when they are added at once', async () => {
      const added = await Promise.all(['x', 'y', 'z'].map((title) => backlog.add(title)))
      expect(added.map((item) => item.number).sort()).toEqual([2, 3, 4])
    })

    it('gives the claim back when the session is archived, teammates included', async () => {
      await plane.spawnPeer({
        spawnerSessionId: 'a',
        sessionId: 'mate',
        mainThreadId: 'mate-thread',
        brief: 'help',
      })
      await backlog.add('second')
      await backlog.claim(2, 'mate')
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: T0 })
      await isHeldBy(null)
      expect((await backlog.read(2)).item.sessionId).toBeNull()
      const { item, entries } = await backlog.read(1)
      expect(item).toMatchObject({ state: EBacklogState.Found, area: [] })
      expect(entries.at(-1)).toMatchObject({
        kind: EBacklogEntryKind.ClaimEnded,
        sessionId: 'a',
        sessionTitle: 'Title a',
        note: EClaimEnd.Archived,
      })
      expect((await backlog.claim(1, 'b')).ok).toBe(true)
      await expect(backlog.claim(1, 'a')).rejects.toThrow(BacklogInvalidError)
    })

    it('gives the claim back when the session fails', async () => {
      await backlog.append({
        ...held,
        bodies: [
          said('go'),
          turnStarted,
          runFailed(ERunFailureKind.Stalled),
          turnEnded(ETurnOutcome.Failed),
        ],
      })
      await isHeldBy(null)
      expect((await backlog.read(1)).entries.at(-1)).toMatchObject({ note: EClaimEnd.Failed })
    })

    it('gives the claim back when the session cannot start', async () => {
      await backlog.append({
        ...held,
        bodies: [{ type: 'session-start-failed', reason: 'no pod', inboxHead: 0, permanent: true }],
      })
      await isHeldBy(null)
    })

    it('keeps the claim when the provider refuses a credential', async () => {
      await backlog.append({
        ...held,
        bodies: [
          said('go'),
          turnStarted,
          runFailed(ERunFailureKind.Quota),
          turnEnded(ETurnOutcome.Failed),
        ],
      })
      await isHeldBy('a')
    })

    it('keeps the claim through a finished turn, a sleep and a move to another host', async () => {
      await backlog.append({
        ...held,
        bodies: [said('go'), turnStarted, turnEnded(ETurnOutcome.Completed)],
      })
      await plane.revoke({ sessionId: 'a', wantsHolder: false })
      await plane.parkPod({ sessionId: 'a' })
      await isHeldBy('a')
      await plane.clearPodPark({ sessionId: 'a' })
      await plane.grant({ sessionId: 'a', hostId: 9002 })
      await plane.grant({ sessionId: 'a', hostId: 9003 })
      await isHeldBy('a')
    })

    it('leaves an item with an open pull request in review when the session ends', async () => {
      const pullRequest = { repo: 'acme/app', number: 7, state: EBacklogPullRequestState.Open }
      await backlog.change(
        1,
        { type: EBacklogChange.LinkPullRequest, pullRequest },
        sessionActor('a'),
      )
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: T0 })
      expect((await backlog.read(1)).item).toMatchObject({
        state: EBacklogState.InReview,
        sessionId: null,
        pullRequest,
        area: ['packages/control'],
      })
    })

    it('refuses a claim above the limit of the project', async () => {
      await params.setBacklogLimit({ projectId: PROJECT, limit: 1 })
      await backlog.add('second')
      expect(await backlog.claim(2, 'b')).toMatchObject({
        ok: false,
        refusal: EBacklogRefusal.OverLimit,
        holder: null,
      })
      await params.setBacklogLimit({ projectId: PROJECT, limit: 2 })
      expect((await backlog.claim(2, 'b')).ok).toBe(true)
    })

    it('refuses a session of another project', async () => {
      await params.seedProject({ projectId: 'project-2', name: 'Other' })
      await plane.createSession({
        sessionId: 'elsewhere',
        userId: SCOPE.userId,
        projectId: 'project-2',
        mainThreadId: 'elsewhere-thread',
      })
      await expect(backlog.claim(1, 'elsewhere')).rejects.toThrow(BacklogInvalidError)
    })
  })
}
