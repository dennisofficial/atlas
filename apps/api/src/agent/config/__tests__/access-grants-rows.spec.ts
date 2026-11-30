import { describe, expect, it } from 'bun:test'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { accessSourceOf } from '../access-grants'
import { seedGroup, seedOwner } from './config-reader.fixture'

const testDb = useTestDatabase()

const lookup = { userId: 'user-1', projectId: 'proj-1' }

const seedAccess = async (): Promise<void> => {
  const { db } = testDb()
  await seedOwner(db)
  await seedGroup(db)
  const { public: orm } = db.orm
  await orm.UserAccessGrant.create({
    id: 'ug-b',
    userId: 'user-1',
    name: 'B',
    instruction: 'use b',
  })
  await orm.UserAccessGrant.create({
    id: 'ug-a',
    userId: 'user-1',
    name: 'A',
    instruction: 'use a',
  })
  await orm.GroupAccessGrant.create({ id: 'gg-1', groupId: 'grp-1', name: 'G', instruction: '' })
  await orm.ProjectAccessGrant.create({
    id: 'pg-1',
    projectId: 'proj-1',
    name: 'P',
    instruction: 'use p',
  })
  await orm.UserSecret.create({
    id: 'us-2',
    userId: 'user-1',
    grantId: 'ug-a',
    name: 'TOKEN_B',
    sealedValue: 'x',
  })
  await orm.UserSecret.create({
    id: 'us-1',
    userId: 'user-1',
    grantId: 'ug-a',
    name: 'TOKEN_A',
    sealedValue: 'x',
  })
  await orm.GroupSecret.create({
    id: 'gs-1',
    groupId: 'grp-1',
    grantId: 'gg-1',
    name: 'GROUP_KEY',
    sealedValue: 'x',
  })
  await orm.ProjectSecret.create({
    id: 'ps-1',
    projectId: 'proj-1',
    grantId: 'pg-1',
    name: 'PROJECT_KEY',
    sealedValue: 'x',
  })
  await orm.UserFileMount.create({
    id: 'uf-1',
    userId: 'user-1',
    grantId: 'ug-b',
    path: '/z',
    sealedContents: 'x',
  })
  await orm.UserFileMount.create({
    id: 'uf-2',
    userId: 'user-1',
    grantId: 'ug-b',
    path: '/a',
    sealedContents: 'x',
  })
  await orm.GroupFileMount.create({
    id: 'gf-1',
    groupId: 'grp-1',
    grantId: 'gg-1',
    path: '/g',
    sealedContents: 'x',
  })
  await orm.ProjectFileMount.create({
    id: 'pf-1',
    projectId: 'proj-1',
    grantId: 'pg-1',
    path: '/p',
    sealedContents: 'x',
  })
}

describe('accessSourceOf rows', () => {
  it('reads the user, group and project layers, each ordered by name or path', async () => {
    await seedAccess()
    const rows = await accessSourceOf({ databaseUrl: testDb().url }).read(lookup)
    expect(rows).toEqual({
      group: { id: 'grp-1', name: 'Comp AI' },
      userGrants: [
        { id: 'ug-a', name: 'A', instruction: 'use a' },
        { id: 'ug-b', name: 'B', instruction: 'use b' },
      ],
      groupGrants: [{ id: 'gg-1', name: 'G', instruction: '' }],
      projectGrants: [{ id: 'pg-1', name: 'P', instruction: 'use p' }],
      userSecrets: [
        { name: 'TOKEN_A', grantId: 'ug-a' },
        { name: 'TOKEN_B', grantId: 'ug-a' },
      ],
      groupSecrets: [{ name: 'GROUP_KEY', grantId: 'gg-1' }],
      projectSecrets: [{ name: 'PROJECT_KEY', grantId: 'pg-1' }],
      userFiles: [
        { path: '/a', grantId: 'ug-b' },
        { path: '/z', grantId: 'ug-b' },
      ],
      groupFiles: [{ path: '/g', grantId: 'gg-1' }],
      projectFiles: [{ path: '/p', grantId: 'pg-1' }],
    })
  })

  it('reads everything in one statement', async () => {
    await seedAccess()
    const source = accessSourceOf({ databaseUrl: testDb().url })
    await source.read(lookup)
    const counter = countQueries()
    await source.read(lookup)
    expect(counter.stop()).toHaveLength(1)
  })

  it('has no group or project rows for a session without a project', async () => {
    await seedAccess()
    const rows = await accessSourceOf({ databaseUrl: testDb().url }).read({
      userId: 'user-1',
      projectId: null,
    })
    expect(rows.group).toBeNull()
    expect(rows.groupGrants).toEqual([])
    expect(rows.projectSecrets).toEqual([])
    expect(rows.projectFiles).toEqual([])
    expect(rows.userGrants).toHaveLength(2)
  })

  it('has no group rows for a project outside a group', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const rows = await accessSourceOf({ databaseUrl: testDb().url }).read(lookup)
    expect(rows.group).toBeNull()
    expect(rows.groupSecrets).toEqual([])
  })
})
