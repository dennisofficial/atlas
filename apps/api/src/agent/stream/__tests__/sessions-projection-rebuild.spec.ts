import { afterEach, describe, expect, it } from 'bun:test'

import { emptyDigestTimings } from '@dltech/atlas-control'
import { EStreamSubscribeKind } from '@dltech/atlas-protocol'

import { FollowRig, OWNER, SESSION } from './follow-rig'

const AT = '2026-11-02T12:00:00.000Z'

describe('sessions subscription during a projection rebuild', () => {
  let rig: FollowRig | undefined

  afterEach(() => rig?.dispose())

  it('keeps status, branch and PR in the snapshot while a retired fold catches up', async () => {
    const active = new FollowRig()
    rig = active
    await active.seed({ events: 0 })
    active.store.setPrState({
      repo: 'acme/app',
      number: 7,
      title: 'Keep metadata',
      state: 'open',
      headSha: 'b2',
      checksRunning: 0,
      checksPassed: 2,
      checksFailed: 0,
      checksExpected: 0,
      mergeQueued: false,
      autoMerge: false,
      mergeable: true,
      updatedAt: AT,
      closedAt: null,
      mergedAt: null,
      headRepoFullName: 'acme/app',
      headBranch: 'feat',
    })
    await active.append([
      {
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
      },
    ])
    await active.store.transact(async (tx) => {
      const view = await tx.readSessionView(SESSION)
      if (view === undefined) throw new Error('missing seeded view')
      await tx.writeSessionView({ ...view, foldKey: 'retired' })
    })

    const subscription = active.open()
    await subscription.handle({
      type: 'subscribe',
      id: 'list',
      kind: EStreamSubscribeKind.Sessions,
    })

    const row = active.frames('snapshot')[0]?.rows[0]
    expect(row).toMatchObject({
      sessionId: SESSION,
      status: { state: expect.any(String) },
      primaryBranch: 'feat',
      pullRequest: { number: 7, state: 'open', checks: { passed: 2 } },
    })
    expect(active.analytics.eventsOf('sessions_list_timed')[0]?.properties.stale_rows).toBe(1)

    await active.plane.viewCatchUpIdle()
    const timings = emptyDigestTimings()
    await active.plane.listSessionDigests({ userId: OWNER, limit: 10, withView: true, timings })
    expect(timings.staleRows).toBe(0)
    await active.settled()
    for (const frame of active.frames('upsert')) {
      expect(frame.row.primaryBranch).toBe('feat')
      expect(frame.row.pullRequest?.number).toBe(7)
      expect(frame.row.status).toBeDefined()
    }
  })
})
