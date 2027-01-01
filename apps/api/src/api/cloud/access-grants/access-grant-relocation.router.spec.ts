import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import type { INestApplication } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { createProjectAs } from '../projects/projects.router.fixture'
import { CONFIRMED_PREFIX, dataOf, trpcMutation, trpcQuery } from '../session-trpc-test-app'
import {
  accessGrantApi,
  buildAccessGrantsApp,
  groupScope,
  PERSONAL,
  projectScope,
  savedId,
} from './access-grants.router.fixture'

const REVEAL_TOKEN = `${CONFIRMED_PREFIX}session-a`

describe('access grants relocation between layers', () => {
  useTestDatabase()
  let app: INestApplication
  let api: ReturnType<typeof accessGrantApi>
  let groupId: string

  const createGroup = async (name: string): Promise<string> => {
    const response = await trpcMutation({
      app,
      path: 'projectGroups.save',
      token: 'session-a',
      input: { name },
    }).expect(200)
    return savedId(response.body)
  }

  const personalGrantNamed = (name: string) => db.orm.public.UserAccessGrant.where({ name }).first()
  const groupGrantNamed = (name: string) =>
    db.orm.public.GroupAccessGrant.where({ groupId, name }).first()

  beforeEach(async () => {
    await seedSessionUsers()
    app = await buildAccessGrantsApp()
    api = accessGrantApi(app)
    groupId = await createGroup('Comp AI')
  })

  afterEach(async () => {
    await app.close()
  })

  it('moves a personal grant with its secrets and files into a project', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api.setSecret({ name: 'MOVE_ME', value: 'secret-value' }).expect(200)
    const sourceId = (await personalGrantNamed('MOVE_ME'))?.id ?? ''
    await api
      .personalMount({
        procedure: 'set',
        input: { path: '~/moved', contents: 'file-value', grantId: sourceId },
      })
      .expect(200)

    const moved = await api
      .moveGrant({ input: { scope: PERSONAL, id: sourceId, target: projectScope(projectId) } })
      .expect(200)
    const movedId = (dataOf(moved.body) as { id: string }).id

    expect(await personalGrantNamed('MOVE_ME')).toBeNull()
    expect(await db.orm.public.UserSecret.where({ name: 'MOVE_ME' }).first()).toBeNull()
    expect((await api.list({ scope: projectScope(projectId) }))[0]).toMatchObject({
      id: movedId,
      name: 'MOVE_ME',
      secrets: [{ name: 'MOVE_ME' }],
      files: [{ path: '~/moved', mode: 384 }],
    })
    const secret = await api
      .projectQuery({
        procedure: 'revealSecret',
        token: REVEAL_TOKEN,
        input: { projectId, name: 'MOVE_ME' },
      })
      .expect(200)
    expect(dataOf(secret.body)).toEqual({ value: 'secret-value' })
    const file = await api
      .projectQuery({
        procedure: 'revealFileMount',
        token: REVEAL_TOKEN,
        input: { projectId, path: '~/moved' },
      })
      .expect(200)
    expect(dataOf(file.body)).toEqual({ contents: 'file-value' })
  })

  it('moves a project grant into a group', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api
      .projectCall({
        procedure: 'setSecret',
        input: { projectId, name: 'GROUP_BOUND', value: 'project-value' },
      })
      .expect(200)
    const source = await db.orm.public.ProjectAccessGrant.where({
      projectId,
      name: 'GROUP_BOUND',
    }).first()

    await api
      .moveGrant({
        input: {
          scope: projectScope(projectId),
          id: source?.id ?? '',
          target: groupScope(groupId),
        },
      })
      .expect(200)

    expect(
      await db.orm.public.ProjectAccessGrant.where({ projectId, name: 'GROUP_BOUND' }).first(),
    ).toBeNull()
    expect((await api.list({ scope: groupScope(groupId) }))[0]).toMatchObject({
      name: 'GROUP_BOUND',
      secrets: [{ name: 'GROUP_BOUND' }],
    })
    const revealed = await api
      .groupQuery({
        procedure: 'revealSecret',
        token: REVEAL_TOKEN,
        input: { groupId, name: 'GROUP_BOUND' },
      })
      .expect(200)
    expect(dataOf(revealed.body)).toEqual({ value: 'project-value' })
  })

  it('moves a group grant into personal', async () => {
    await api
      .groupCall({
        procedure: 'setSecret',
        input: { groupId, name: 'MY_TOKEN', value: 'g-value' },
      })
      .expect(200)
    const source = await groupGrantNamed('MY_TOKEN')
    await api
      .groupCall({
        procedure: 'setFileMount',
        input: { groupId, path: '~/.npmrc', contents: 'registry', grantId: source?.id },
      })
      .expect(200)

    await api
      .moveGrant({
        input: { scope: groupScope(groupId), id: source?.id ?? '', target: PERSONAL },
      })
      .expect(200)

    expect(await groupGrantNamed('MY_TOKEN')).toBeNull()
    expect((await api.list({ scope: PERSONAL }))[0]).toMatchObject({
      name: 'MY_TOKEN',
      secrets: [{ name: 'MY_TOKEN' }],
      files: [{ path: '~/.npmrc' }],
    })
    const revealed = await trpcQuery({
      app,
      path: 'secrets.reveal',
      token: REVEAL_TOKEN,
      input: { name: 'MY_TOKEN' },
    }).expect(200)
    expect(dataOf(revealed.body)).toEqual({ value: 'g-value' })
    const file = await api
      .personalMountQuery({ procedure: 'reveal', token: REVEAL_TOKEN, input: { path: '~/.npmrc' } })
      .expect(200)
    expect(dataOf(file.body)).toEqual({ contents: 'registry' })
  })

  it('refuses a move to the layer the grant is already in', async () => {
    await api.setSecret({ name: 'STAY', value: 'v' }).expect(200)
    const id = (await personalGrantNamed('STAY'))?.id ?? ''

    await api.moveGrant({ input: { scope: PERSONAL, id, target: PERSONAL } }).expect(400)
    expect(await personalGrantNamed('STAY')).not.toBeNull()
  })

  it('refuses a target that already has a grant with that name', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api
      .save({ input: { scope: projectScope(projectId), name: 'shared', instruction: '' } })
      .expect(200)
    await api.save({ input: { scope: PERSONAL, name: 'shared', instruction: '' } }).expect(200)
    const id = (await personalGrantNamed('shared'))?.id ?? ''

    const refused = await api
      .moveGrant({ input: { scope: PERSONAL, id, target: projectScope(projectId) } })
      .expect(409)
    expect(refused.text).toContain('a grant with that name already exists there')
    expect(await personalGrantNamed('shared')).not.toBeNull()
  })

  it('refuses a member clash and leaves both layers untouched', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api
      .projectCall({
        procedure: 'setSecret',
        input: { projectId, name: 'CLASH', value: 'theirs' },
      })
      .expect(200)
    const id = savedId(
      (await api.save({ input: { scope: PERSONAL, name: 'mine', instruction: '' } }).expect(200))
        .body,
    )
    await api.setSecret({ name: 'CLASH', value: 'mine', grantId: id }).expect(200)

    const refused = await api
      .moveGrant({ input: { scope: PERSONAL, id, target: projectScope(projectId) } })
      .expect(409)
    expect(refused.text).toContain('CLASH')
    expect((await api.list({ scope: PERSONAL }))[0]).toMatchObject({
      id,
      secrets: [{ name: 'CLASH' }],
    })
    expect(await db.orm.public.ProjectAccessGrant.where({ projectId }).all()).toHaveLength(1)
    expect(
      (await db.orm.public.ProjectSecret.where({ projectId, name: 'CLASH' }).first())?.grantId,
    ).not.toBe(id)
  })

  it('refuses a repository path for a personal target', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api
      .projectCall({
        procedure: 'setFileMount',
        input: { projectId, path: 'apps/api/.env', contents: 'v' },
      })
      .expect(200)
    const source = await db.orm.public.ProjectAccessGrant.where({
      projectId,
      name: 'apps/api/.env',
    }).first()

    const refused = await api
      .moveGrant({
        input: { scope: projectScope(projectId), id: source?.id ?? '', target: PERSONAL },
      })
      .expect(400)
    expect(refused.text).toContain('apps/api/.env')
    expect(
      await db.orm.public.ProjectAccessGrant.where({ projectId, name: 'apps/api/.env' }).first(),
    ).not.toBeNull()
  })

  it('carries a repository path from a project to a group and back', async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    const project = projectScope(projectId)
    const group = groupScope(groupId)
    await api
      .projectCall({
        procedure: 'setFileMount',
        input: { projectId, path: 'apps/api/.env', contents: 'v' },
      })
      .expect(200)
    const files = [{ path: 'apps/api/.env' }]
    const id = (await api.list({ scope: project }))[0]?.id ?? ''

    const there = await api.moveGrant({ input: { scope: project, id, target: group } }).expect(200)
    expect(await api.list({ scope: group })).toMatchObject([{ files }])

    await api
      .moveGrant({ input: { scope: group, id: savedId(there.body), target: project } })
      .expect(200)
    expect(await api.list({ scope: project })).toMatchObject([{ files }])
    expect(await api.list({ scope: group })).toEqual([])
  })

  it("refuses another user's project as the target", async () => {
    const projectId = await createProjectAs({ app, token: 'session-a' })
    await api.setSecret({ token: 'session-b', name: 'MINE', value: 'v' }).expect(200)
    const id = (await db.orm.public.UserAccessGrant.where({ name: 'MINE' }).first())?.id

    await api
      .moveGrant({
        token: 'session-b',
        input: { scope: PERSONAL, id: id ?? '', target: projectScope(projectId) },
      })
      .expect(404)
    expect(await personalGrantNamed('MINE')).not.toBeNull()
  })
})
