import { describe, expect, it } from 'bun:test'

import { EDataSource, missingDataSourcesOf } from '@dltech/atlas-core'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { PostgresControlStore } from '../src/postgres'

const USER = 'fa-user'
const OTHER_USER = 'fa-other'
const PROJECT = 'fa-project'
const OTHER_PROJECT = 'fa-other-project'
const GROUP = 'fa-group'

const database = useTestDatabase()

const seedAccess = async () => {
  const { db } = database()
  for (const id of [USER, OTHER_USER]) await seedUser({ db, id })
  await db.orm.public.ProjectGroup.create({ id: GROUP, userId: USER, name: 'group' })
  for (const [id, groupId] of [
    [PROJECT, GROUP],
    [OTHER_PROJECT, null],
  ] as const) {
    await db.orm.public.Project.create({
      id,
      name: id,
      ownerUserId: USER,
      createdById: USER,
      repo: null,
      groupId,
    })
  }
  await db.orm.public.UserAccessGrant.create({ id: 'ug', userId: USER, name: 'user grant' })
  await db.orm.public.UserSecret.create({
    id: 'us',
    userId: USER,
    grantId: 'ug',
    name: 'USER_SECRET',
    sealedValue: 'sealed',
  })
  await db.orm.public.ProjectAccessGrant.create({
    id: 'pg',
    projectId: PROJECT,
    name: 'project grant',
  })
  await db.orm.public.ProjectSecret.create({
    id: 'ps',
    projectId: PROJECT,
    grantId: 'pg',
    name: 'PROJECT_SECRET',
    sealedValue: 'sealed',
  })
  await db.orm.public.GroupAccessGrant.create({ id: 'gg', groupId: GROUP, name: 'PostHog EU' })
  await db.orm.public.GroupSecret.create({
    id: 'gs',
    groupId: GROUP,
    grantId: 'gg',
    name: 'PLANETSCALE_TOKEN',
    sealedValue: 'sealed',
  })
}

const accessNames = async (args: { userId: string; projectId: string }): Promise<string[]> => {
  const store = new PostgresControlStore(database().db)
  const names = await store.transact((tx) => tx.readAccessNames(args))
  return [...names].sort()
}

describe('the access names a factory reads', () => {
  it('holds every grant and secret of the user, the project and its group', async () => {
    await seedAccess()

    const names = await accessNames({ userId: USER, projectId: PROJECT })

    expect(names).toEqual(
      [
        'user grant',
        'USER_SECRET',
        'project grant',
        'PROJECT_SECRET',
        'PostHog EU',
        'PLANETSCALE_TOKEN',
      ].sort(),
    )
    expect(missingDataSourcesOf(names)).toEqual([])
  })

  it('holds nothing of another project, group or user', async () => {
    await seedAccess()

    expect(await accessNames({ userId: OTHER_USER, projectId: OTHER_PROJECT })).toEqual([])
    const own = await accessNames({ userId: USER, projectId: OTHER_PROJECT })
    expect(own).toEqual(['USER_SECRET', 'user grant'])
    expect(missingDataSourcesOf(own)).toEqual([EDataSource.Posthog, EDataSource.Planetscale])
  })
})
