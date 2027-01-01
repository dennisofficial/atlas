import { beforeEach, describe, expect, it } from 'bun:test'

import { ControlPlane } from '@dltech/atlas-control'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { EBacklogActor, EBacklogChange } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { LINKED_ITEM_TARGET_MS, renewBacklogPullTargets } from './github-backlog-pull-targets'
import { ensureUser } from './testing/github-seed'

const SCOPE = { userId: 'usr_1', projectId: 'project-1' }
const OPERATOR = { kind: EBacklogActor.Operator as const }
const NOW = new Date('2027-01-01T12:00:00.000Z')
const DAY_LATER = new Date(NOW.getTime() + LINKED_ITEM_TARGET_MS + 1)

const targets = () => db.orm.public.GithubTrackingTarget.where({ kind: 'pull-request' }).all()

describe('renewBacklogPullTargets', () => {
  useTestDatabase()

  let plane: ControlPlane

  const link = async (number: number) => {
    await plane.backlog.add({
      ...SCOPE,
      by: OPERATOR,
      draft: { title: `item ${number}`, routineId: null, problem: 'wrong', evidence: '' },
    })
    await plane.backlog.change({
      ...SCOPE,
      by: OPERATOR,
      number,
      changes: [],
      pullRequest: { repo: 'Compai/App', number: 42 },
    })
  }

  beforeEach(async () => {
    await ensureUser(SCOPE.userId)
    await db.orm.public.Project.create({
      id: SCOPE.projectId,
      name: 'App',
      ownerUserId: SCOPE.userId,
      createdById: SCOPE.userId,
      repo: null,
    })
    plane = new ControlPlane({ store: new PostgresControlStore(db) })
  })

  it('keeps the pull request of an open item tracked, day after day', async () => {
    await link(1)
    await link(2)
    expect(await renewBacklogPullTargets({ now: NOW })).toBe(1)
    expect(await targets()).toMatchObject([
      { userId: SCOPE.userId, repoFullName: 'compai/app', prNumber: 42, branch: '' },
    ])
    expect(await renewBacklogPullTargets({ now: NOW })).toBe(0)
    expect(await renewBacklogPullTargets({ now: DAY_LATER })).toBe(1)
    const [target] = await targets()
    expect(target?.liveUntil.getTime()).toBe(DAY_LATER.getTime() + LINKED_ITEM_TARGET_MS)
  })

  it('leaves a target alone while a subscription keeps it live', async () => {
    await link(1)
    const liveUntil = new Date(NOW.getTime() + 60_000)
    await db.orm.public.GithubTrackingTarget.create({
      userId: SCOPE.userId,
      kind: 'pull-request',
      repoFullName: 'compai/app',
      prNumber: 42,
      liveUntil,
    })
    expect(await renewBacklogPullTargets({ now: NOW })).toBe(0)
    expect((await targets())[0]?.liveUntil).toEqual(liveUntil)
  })

  it('stops when the item is dropped', async () => {
    await link(1)
    await plane.backlog.change({
      ...SCOPE,
      by: OPERATOR,
      number: 1,
      changes: [{ type: EBacklogChange.Drop, reason: 'by design' }],
    })
    expect(await renewBacklogPullTargets({ now: NOW })).toBe(0)
  })
})
