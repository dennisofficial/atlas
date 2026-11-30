import type { Db } from '@dltech/atlas-db'
import { UnknownThreadError } from '@dltech/atlas-control'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { ECloudSetting } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { seedOwner } from '../../config/__tests__/config-reader.fixture'
import { settingsVersionsOf } from '../settings-versions'
import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'

const testDb = useTestDatabase()

const THREAD = 't-1'

const USER = 'user-1'

const PROJECT = 'proj-1'

const versionOf = (args: { count: number; touchedAt: Date | null }): string =>
  `${args.count}:${args.touchedAt?.getTime() ?? 0}`

const OWNER_WHERE = {
  user: { userId: USER },
  group: { groupId: 'grp-1' },
  project: { projectId: PROJECT },
} as const

const seedSkill = async (args: { db: Db; name: string; owner: 'user' | 'group' | 'project' }) =>
  await args.db.orm.public.Skill.create({
    name: args.name,
    description: `${args.name} description`,
    ...OWNER_WHERE[args.owner],
  })

const seedMcp = async (args: {
  db: Db
  name: string
  owner?: 'user' | 'group' | 'project'
  oauthUpdatedAt?: Date
}) =>
  await args.db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).create({
    id: `srv-${args.name}`,
    name: args.name,
    sealedSpec: 'sealed',
    ...OWNER_WHERE[args.owner ?? 'user'],
    ...(args.oauthUpdatedAt === undefined
      ? {}
      : {
          oauthStatus: 'active',
          oauthSealed: 'sealed',
          oauthServerUrl: 'https://mcp.example.com/mcp',
          oauthUpdatedAt: args.oauthUpdatedAt,
        }),
  })

const seedInstructions = async (args: { db: Db; path?: string; userId?: string }) =>
  await args.db.orm.public.UserFile.create({
    userId: args.userId ?? USER,
    tree: 'instructions',
    path: args.path ?? '.atlas/ATLAS.md',
    revision: 1,
    contentHash: 'h',
    content: Buffer.from('# atlas'),
  })

const versionsOf = async (db: Db) => await settingsVersionsOf({ db, threadId: THREAD })

describe('settingsVersionsOf', () => {
  it('versions each setting from the rows of the thread owner', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const userSkill = await seedSkill({ db, name: 'one', owner: 'user' })
    const projectSkill = await seedSkill({ db, name: 'two', owner: 'project' })
    const server = await seedMcp({ db, name: 'docs' })
    const file = await seedInstructions({ db })

    const versions = await versionsOf(db)

    expect(versions).toEqual({
      [ECloudSetting.McpServers]: versionOf({ count: 1, touchedAt: server.updatedAt }),
      [ECloudSetting.Skills]: versionOf({
        count: 2,
        touchedAt: new Date(
          Math.max(userSkill.updatedAt.getTime(), projectSkill.updatedAt.getTime()),
        ),
      }),
      [ECloudSetting.PersonalInstructions]: versionOf({ count: 1, touchedAt: file.updatedAt }),
      [ECloudSetting.Files]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Signing]: versionOf({ count: 0, touchedAt: null }),
    })
  })

  it('counts the group rows of the thread owner project', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await db.orm.public.ProjectGroup.create({ id: 'grp-1', userId: USER, name: 'Comp AI' })
    await db.orm.public.Project.where({ id: PROJECT }).update({ groupId: 'grp-1' })
    const skill = await seedSkill({ db, name: 'one', owner: 'group' })
    const server = await seedMcp({ db, name: 'docs', owner: 'group' })

    const versions = await versionsOf(db)

    expect(versions).toEqual({
      [ECloudSetting.McpServers]: versionOf({ count: 1, touchedAt: server.updatedAt }),
      [ECloudSetting.Skills]: versionOf({ count: 1, touchedAt: skill.updatedAt }),
      [ECloudSetting.PersonalInstructions]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Files]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Signing]: versionOf({ count: 0, touchedAt: null }),
    })
  })

  it('counts the project instruction of the thread owner project', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const project = await db.orm.public.ProjectInstruction.create({
      projectId: PROJECT,
      content: 'use the staging database',
    })

    const versions = await versionsOf(db)

    expect(versions[ECloudSetting.PersonalInstructions]).toBe(
      versionOf({ count: 1, touchedAt: project.updatedAt }),
    )
  })

  it('counts the group instruction of the thread owner project', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await db.orm.public.ProjectGroup.create({ id: 'grp-1', userId: USER, name: 'Comp AI' })
    await db.orm.public.Project.where({ id: PROJECT }).update({ groupId: 'grp-1' })
    const file = await seedInstructions({ db })
    const group = await db.orm.public.GroupInstruction.create({
      groupId: 'grp-1',
      content: 'the group ships on Fridays',
    })

    const versions = await versionsOf(db)

    expect(versions[ECloudSetting.PersonalInstructions]).toBe(
      versionOf({
        count: 2,
        touchedAt: new Date(Math.max(file.updatedAt.getTime(), group.updatedAt.getTime())),
      }),
    )
  })

  it('answers the same version twice while nothing changed', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'one', owner: 'user' })
    await seedMcp({ db, name: 'docs' })
    await seedInstructions({ db })

    expect(await versionsOf(db)).toEqual(await versionsOf(db))
  })

  it('changes the skills version when a skill goes away', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'one', owner: 'user' })
    const doomed = await seedSkill({ db, name: 'two', owner: 'user' })
    const before = await versionsOf(db)

    await db.orm.public.Skill.where({ id: doomed.id }).delete()
    const after = await versionsOf(db)

    expect(after[ECloudSetting.Skills]).not.toBe(before[ECloudSetting.Skills])
    expect(after[ECloudSetting.Skills].startsWith('1:')).toBe(true)
    expect(after[ECloudSetting.McpServers]).toBe(before[ECloudSetting.McpServers])
    expect(after[ECloudSetting.PersonalInstructions]).toBe(
      before[ECloudSetting.PersonalInstructions],
    )
  })

  it('changes the mcp version when a sign-in finishes', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const plain = await seedMcp({ db, name: 'docs' })
    const signedInAt = new Date(plain.updatedAt.getTime() + 60_000)
    const granted = await seedMcp({ db, name: 'posthog', oauthUpdatedAt: signedInAt })

    const versions = await versionsOf(db)

    expect(versions[ECloudSetting.McpServers]).toBe(
      versionOf({ count: 2, touchedAt: granted.oauthUpdatedAt }),
    )
  })

  it('leaves out another user and other files', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await db.orm.public.User.create({ id: 'user-2', name: 'v', email: 'v@test.local' })
    await db.orm.public.Skill.create({ name: 'theirs', description: 'd', userId: 'user-2' })
    await seedInstructions({ db, path: '.atlas/OTHER.md' })

    const versions = await versionsOf(db)

    expect(versions).toEqual({
      [ECloudSetting.McpServers]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Skills]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.PersonalInstructions]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Files]: versionOf({ count: 0, touchedAt: null }),
      [ECloudSetting.Signing]: versionOf({ count: 0, touchedAt: null }),
    })
  })

  it('reads the owner and every version in one statement', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'one', owner: 'user' })
    const counter = countQueries()
    await versionsOf(db)
    expect(counter.stop()).toHaveLength(1)
  })

  it('versions a sub-agent thread from the session that owns it', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const skill = await seedSkill({ db, name: 'one', owner: 'project' })
    await db.orm.public.Thread.create({
      id: 't-child',
      sessionId: 's-1',
      headSeq: 0,
      headHash: 'genesis',
      visibility: '{"spans":[]}',
      createdAt: new Date(),
    })

    const versions = await settingsVersionsOf({ db, threadId: 't-child' })

    expect(versions[ECloudSetting.Skills]).toBe(versionOf({ count: 1, touchedAt: skill.updatedAt }))
  })

  it('refuses a thread no session owns', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await expect(settingsVersionsOf({ db, threadId: 'nobody' })).rejects.toBeInstanceOf(
      UnknownThreadError,
    )
  })

  it('versions a session without a project from the user rows alone', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await db.orm.public.Session.where({ id: 's-1' }).update({ projectId: null })
    const skill = await seedSkill({ db, name: 'one', owner: 'user' })
    await seedSkill({ db, name: 'two', owner: 'project' })

    const versions = await versionsOf(db)

    expect(versions[ECloudSetting.Skills]).toBe(versionOf({ count: 1, touchedAt: skill.updatedAt }))
  })
})

const seedFileMounts = async (db: Db) => {
  await db.orm.public.ProjectGroup.create({ id: 'grp-1', userId: USER, name: 'Comp AI' })
  await db.orm.public.Project.where({ id: PROJECT }).update({ groupId: 'grp-1' })
  await db.orm.public.UserAccessGrant.create({ id: 'uag-1', userId: USER, name: 'g' })
  await db.orm.public.GroupAccessGrant.create({ id: 'gag-1', groupId: 'grp-1', name: 'g' })
  await db.orm.public.ProjectAccessGrant.create({ id: 'pag-1', projectId: PROJECT, name: 'g' })
  const user = await db.orm.public.UserFileMount.create({
    id: 'ufm-1',
    userId: USER,
    grantId: 'uag-1',
    path: '~/.a',
    sealedContents: 'one',
  })
  const group = await db.orm.public.GroupFileMount.create({
    id: 'gfm-1',
    groupId: 'grp-1',
    grantId: 'gag-1',
    path: '.b',
    sealedContents: 'one',
  })
  const project = await db.orm.public.ProjectFileMount.create({
    id: 'pfm-1',
    projectId: PROJECT,
    grantId: 'pag-1',
    path: '.c',
    sealedContents: 'one',
  })
  return { user, group, project }
}

describe('settingsVersionsOf files and signing', () => {
  it('versions the user, group and project file mounts together', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const { user, group, project } = await seedFileMounts(db)

    const versions = await versionsOf(db)

    expect(versions[ECloudSetting.Files]).toBe(
      versionOf({
        count: 3,
        touchedAt: new Date(
          Math.max(
            user.updatedAt.getTime(),
            group.updatedAt.getTime(),
            project.updatedAt.getTime(),
          ),
        ),
      }),
    )
    expect(versions[ECloudSetting.Signing]).toBe(versionOf({ count: 0, touchedAt: null }))
  })

  it('changes the files version when a mount is edited or removed', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedFileMounts(db)
    const before = (await versionsOf(db))[ECloudSetting.Files]

    await new Promise((resolve) => setTimeout(resolve, 5))
    await db.orm.public.ProjectFileMount.where({ id: 'pfm-1' }).update({ sealedContents: 'two' })
    const edited = (await versionsOf(db))[ECloudSetting.Files]
    expect(edited).not.toBe(before)

    await db.orm.public.UserFileMount.where({ id: 'ufm-1' }).delete()
    const removed = (await versionsOf(db))[ECloudSetting.Files]
    expect(removed).not.toBe(edited)
    expect(removed.startsWith('2:')).toBe(true)
  })

  it('versions the signing key of the owner and leaves the files version alone', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const before = await versionsOf(db)
    const key = await db.orm.public.SshSigningKey.create({
      userId: USER,
      publicKey: 'ssh-ed25519 AAAApublic',
      sealedPrivateKey: 'sealed',
      githubKeyId: 42n,
      userName: 'Dennis',
      userEmail: 'dennis@example.com',
    })

    const after = await versionsOf(db)

    expect(after[ECloudSetting.Signing]).toBe(versionOf({ count: 1, touchedAt: key.updatedAt }))
    expect(after[ECloudSetting.Files]).toBe(before[ECloudSetting.Files])
  })
})
