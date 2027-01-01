import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EBacklogChange,
  EBacklogPullRequestState,
  EBacklogState,
  ERunFailureKind,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { BacklogInvalidError } from '../../errors'
import { backlogHelpers, sessionActor } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { makeHarness, PROJECT, said, T0, type Harness } from './support'

export const FAILED_TURN: readonly RecordEventBody[] = [
  said('go'),
  { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
  { type: 'run-failed', failure: { kind: ERunFailureKind.Stalled, message: 'boom' } },
  {
    type: 'turn-ended',
    turnId: 'turn-1',
    outcome: ETurnOutcome.Failed,
    by: ETurnEndedBy.Host,
  },
]

const pullRequestIn = (state: EBacklogPullRequestState) => ({
  repo: 'acme/app',
  number: 7,
  state,
})

export function describeControlPlaneBacklogClaimEnds(params: ConformanceParams): void {
  describe(`ControlPlane backlog claim ends (${params.name})`, () => {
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
    })

    const holderOf = async (number: number) => (await backlog.read(number)).item.sessionId

    const post = (text: string) =>
      plane.post({
        sessionId: 'a',
        kind: 'message',
        payload: JSON.stringify({ text, via: 'operator' }),
      })

    const linkAs = (sessionId: string) =>
      backlog.change(
        1,
        {
          type: EBacklogChange.LinkPullRequest,
          pullRequest: pullRequestIn(EBacklogPullRequestState.Open),
        },
        sessionActor(sessionId),
      )

    it('keeps the claim of a failed turn when a message already waits for the session', async () => {
      await backlog.claim(1, 'a')
      await post('continue')
      await backlog.append({ ...held, bodies: FAILED_TURN })
      expect(await holderOf(1)).toBe('a')
    })

    it('ends the claim on a failed start, whose own message stays unread', async () => {
      await backlog.claim(1, 'a')
      const { inboxId } = await post('go')
      await backlog.append({
        ...held,
        bodies: [
          { type: 'session-start-failed', reason: 'no pod', inboxHead: inboxId, permanent: true },
        ],
      })
      expect(await holderOf(1)).toBeNull()
    })

    it('keeps the claim on a failed start when a newer message starts it again', async () => {
      await backlog.claim(1, 'a')
      const { inboxId } = await post('go')
      await post('try again')
      await backlog.append({
        ...held,
        bodies: [
          { type: 'session-start-failed', reason: 'no pod', inboxHead: inboxId, permanent: true },
        ],
      })
      expect(await holderOf(1)).toBe('a')
    })

    it('does not let an archived session take an item by linking its pull request', async () => {
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: T0 })
      await expect(linkAs('a')).rejects.toThrow(BacklogInvalidError)
      expect(await holderOf(1)).toBeNull()
    })

    it('stores the last state of a pull request on a dropped item', async () => {
      await linkAs('a')
      await backlog.change(1, { type: EBacklogChange.Drop, reason: 'by design' })
      await backlog.change(1, {
        type: EBacklogChange.PullRequestMoved,
        state: EBacklogPullRequestState.Closed,
      })
      expect((await backlog.read(1)).item).toMatchObject({
        state: EBacklogState.Dropped,
        pullRequest: pullRequestIn(EBacklogPullRequestState.Closed),
      })
      await backlog.change(1, { type: EBacklogChange.Reopen })
      expect((await backlog.read(1)).item.state).toBe(EBacklogState.Found)
    })
  })
}
