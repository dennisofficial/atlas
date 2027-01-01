import { beforeEach, describe, expect, it } from 'bun:test'
import { EBacklogActor, EBacklogEntryKind, EBacklogState } from '@dltech/atlas-core'

import { followPullRequestIn } from '../../backlog-pull-request-ops'
import type { ControlStorePort } from '../../port'
import { backlogHelpers, OPERATOR, SCOPE, sessionActor } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { branches, prStateOf } from './conformance-views.fixture'
import { makeHarness, PROJECT, T0, type Harness } from './support'

const PULL_REQUEST = { repo: 'acme/app', number: 7 }
const HEAD = { headRepo: 'acme/app', branch: 'feat' }

export function describeControlPlaneBacklogPullRequests(params: ConformanceParams): void {
  describe(`ControlPlane backlog pull requests (${params.name})`, () => {
    let store: ControlStorePort
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>
    let session: { threadId: string; epoch: number }

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      store = params.makeStore()
      plane = makeHarness(store).plane
      backlog = backlogHelpers(plane)
      await backlog.add('first')
      session = await backlog.openSession('a')
    })

    const seed = async (state: string): Promise<void> => {
      await params.seedPrState?.(prStateOf({ number: 7, state, updatedAt: T0 }))
    }

    const link = (by = sessionActor('a'), number = 1) =>
      plane.backlog.change({
        ...SCOPE,
        by,
        number,
        changes: [],
        pullRequest: { repo: 'github.com/Acme/App', number: 7 },
      })

    const follow = (state: string, previousState: string | null = null) =>
      store.transact((tx) =>
        followPullRequestIn({
          tx,
          pullRequest: { ...PULL_REQUEST, state, head: HEAD },
          previousState,
          at: T0,
        }),
      )

    const observe = () => backlog.append({ ...session, bodies: [branches] })

    const itemOf = async (number = 1) => (await backlog.read(number)).item

    it('links a pull request with the state it has now, and tracks it for the session', async () => {
      await seed('draft')
      const outcome = await link()
      expect(outcome).toMatchObject({
        ok: true,
        item: {
          state: EBacklogState.InReview,
          sessionId: 'a',
          pullRequest: { ...PULL_REQUEST, state: 'open' },
        },
      })
      expect(await store.transact((tx) => tx.sessionsTrackingPullRequest(PULL_REQUEST))).toEqual([
        'a',
      ])
    })

    it('ships at once when the linked pull request has merged already', async () => {
      await seed('merged')
      await link(OPERATOR)
      expect(await itemOf()).toMatchObject({ state: EBacklogState.Shipped, sessionId: null })
    })

    it('ships on a merge, puts the item back on a close, and finds it again on a reopen', async () => {
      await backlog.claim(1, 'a')
      await link()
      await follow('closed', 'open')
      expect(await itemOf()).toMatchObject({ state: EBacklogState.Found, sessionId: null })
      const { entries } = await backlog.read(1)
      expect(entries.at(-1)).toMatchObject({
        kind: EBacklogEntryKind.PullRequestClosed,
        actor: EBacklogActor.Github,
        note: 'acme/app#7 closed without a merge',
      })
      await follow('open', 'closed')
      expect(await itemOf()).toMatchObject({ state: EBacklogState.InReview })
      await follow('merged', 'open')
      await follow('merged', 'merged')
      expect(await itemOf()).toMatchObject({ state: EBacklogState.Shipped })
      const shipped = (await backlog.read(1)).entries.filter(
        (entry) => entry.kind === EBacklogEntryKind.Shipped,
      )
      expect(shipped).toHaveLength(1)
    })

    it('links a new pull request to the one item its session works on', async () => {
      await backlog.claim(1, 'a')
      await observe()
      await follow('draft')
      expect(await itemOf()).toMatchObject({
        state: EBacklogState.InReview,
        sessionId: 'a',
        pullRequest: PULL_REQUEST,
      })
    })

    it('links it when the branch is seen only after the pull request', async () => {
      await backlog.claim(1, 'a')
      await seed('open')
      await observe()
      expect(await itemOf()).toMatchObject({ state: EBacklogState.InReview })
    })

    it('guesses nothing: two items, an old pull request or one that has an item', async () => {
      await backlog.add('second')
      await backlog.claim(1, 'a', ['one'])
      await backlog.claim(2, 'a', ['two'])
      await observe()
      await follow('open')
      expect(await itemOf(1)).toMatchObject({ pullRequest: null })
      expect(await itemOf(2)).toMatchObject({ pullRequest: null })
      await link(sessionActor('a'), 2)
      await follow('open')
      expect(await itemOf(1)).toMatchObject({ pullRequest: null })
      await backlog.add('third')
      await follow('open', 'open')
      expect(await itemOf(3)).toMatchObject({ pullRequest: null })
    })

    it('leaves an unlinked pull request alone when it was open before', async () => {
      await observe()
      await backlog.claim(1, 'a')
      await follow('open', 'open')
      expect(await itemOf()).toMatchObject({ state: EBacklogState.InProgress, pullRequest: null })
    })

    it('still ships the item after its session is archived', async () => {
      await backlog.claim(1, 'a')
      await link()
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: T0 })
      expect(await itemOf()).toMatchObject({ state: EBacklogState.InReview, sessionId: null })
      await follow('merged', 'open')
      expect(await itemOf()).toMatchObject({ state: EBacklogState.Shipped })
    })
  })
}
