import { describe, expect, it } from 'bun:test'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'

import { scopedSettingsOf, settingLayersOf } from '../scoped-settings'
import { seedGroup, seedOwner, seedSetting } from './config-reader.fixture'

const testDb = useTestDatabase()

const OWNER = { userId: 'user-1', projectId: 'proj-1' }

const seedLayers = async (): Promise<void> => {
  const { db } = testDb()
  await seedOwner(db)
  await seedGroup(db)
  await seedSetting({ db, scope: 'user', key: 'a', value: 'user-a' })
  await seedSetting({ db, scope: 'user', key: 'b', value: 'user-b' })
  await seedSetting({ db, scope: 'user', key: 'c', value: 'user-c' })
  await db.orm.public.GroupSetting.create({
    id: 'g-b',
    groupId: 'grp-1',
    key: 'b',
    value: 'group-b',
  })
  await db.orm.public.GroupSetting.create({
    id: 'g-c',
    groupId: 'grp-1',
    key: 'c',
    value: 'group-c',
  })
  await seedSetting({ db, scope: 'project', key: 'c', value: 'project-c' })
}

describe('scopedSettingsOf', () => {
  it('lets the project override the group and the group override the user', async () => {
    await seedLayers()
    const settings = await scopedSettingsOf({ db: testDb().db, ...OWNER })
    expect(Object.fromEntries(settings)).toEqual({
      a: 'atlas-setting:v1:"user-a"',
      b: 'group-b',
      c: 'atlas-setting:v1:"project-c"',
    })
  })

  it('keeps the three layers apart', async () => {
    await seedLayers()
    const layers = await settingLayersOf({ db: testDb().db, ...OWNER })
    expect([...layers.user.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect([...layers.group.keys()].sort()).toEqual(['b', 'c'])
    expect([...layers.project.keys()]).toEqual(['c'])
  })

  it('reads every layer in one statement', async () => {
    await seedLayers()
    const counter = countQueries()
    await scopedSettingsOf({ db: testDb().db, ...OWNER })
    expect(counter.stop()).toHaveLength(1)
  })

  it('reads only the user layer for a session without a project', async () => {
    await seedLayers()
    const counter = countQueries()
    const settings = await scopedSettingsOf({
      db: testDb().db,
      userId: 'user-1',
      projectId: null,
    })
    const statements = counter.stop()
    expect(statements).toHaveLength(1)
    expect(statements[0]).not.toContain('"ProjectSetting"')
    expect([...settings.keys()].sort()).toEqual(['a', 'b', 'c'])
  })

  it('has no group layer for a project outside a group', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSetting({ db, scope: 'project', key: 'x', value: 1 })
    const layers = await settingLayersOf({ db, ...OWNER })
    expect(layers.group.size).toBe(0)
    expect(layers.project.size).toBe(1)
  })
})
