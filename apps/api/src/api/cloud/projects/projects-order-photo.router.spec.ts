import type { INestApplication } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { projectPhotoPathnameOf } from '@dltech/atlas-media'
import { FakeImageNormalizer, FakeMediaStore } from '@dltech/atlas-media/testing'
import { MAX_PROJECT_PHOTO_UPLOAD_BYTES } from '@dltech/atlas-wire'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { dataOf, errorMessageOf, trpcMutation, trpcQuery } from '../session-trpc-test-app'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { fakeProjectPhotos, PHOTO_PUBLIC_URL } from './project-photos.fixture'
import { buildProjectsApp, createProjectAs, PROJECT_BODY } from './projects.router.fixture'

type ListedProject = { id: string; photoUrl?: string | null }

const idsOf = (body: unknown): string[] => (dataOf(body) as ListedProject[]).map((p) => p.id)

const base64Of = (bytes: number[]): string => Buffer.from(new Uint8Array(bytes)).toString('base64')

describe('projects router: order and photo', () => {
  useTestDatabase()
  let app: INestApplication
  let store: FakeMediaStore
  let normalizer: FakeImageNormalizer

  const createNamed = (name: string, token = 'session-a') =>
    createProjectAs({ app, token, body: { ...PROJECT_BODY, name } })

  const listIds = async (token = 'session-a') =>
    idsOf((await trpcQuery({ app, path: 'projects.list', token }).expect(200)).body)

  const move = (
    input: { projectId: string; beforeProjectId: string | null },
    token = 'session-a',
  ) => trpcMutation({ app, path: 'projects.move', token, input })

  beforeEach(async () => {
    await seedSessionUsers()
    store = new FakeMediaStore()
    normalizer = new FakeImageNormalizer()
    app = await buildProjectsApp({ photos: fakeProjectPhotos(store, normalizer) })
  })

  afterEach(() => app.close())

  it('puts a new project at the top of the list', async () => {
    const a = await createNamed('a')
    const b = await createNamed('b')
    const c = await createNamed('c')

    expect(await listIds()).toEqual([c, b, a])
  })

  it('moves a project before another and to the end, renumbering the owner rows', async () => {
    const a = await createNamed('a')
    const b = await createNamed('b')
    const c = await createNamed('c')

    const moved = await move({ projectId: a, beforeProjectId: c }).expect(200)
    expect(idsOf(moved.body)).toEqual([a, c, b])

    await move({ projectId: c, beforeProjectId: null }).expect(200)
    expect(await listIds()).toEqual([a, b, c])

    const positions = await db.orm.public.Project.select('id', 'sidebarPosition')
      .where({ ownerUserId: 'user-a' })
      .orderBy((row) => row.sidebarPosition.asc())
      .all()
    expect(positions.map((row) => row.sidebarPosition)).toEqual([0, 1, 2])
  })

  it("refuses to move another user's project or before it", async () => {
    const mine = await createNamed('mine')
    const theirs = await createNamed('theirs', 'session-b')

    await move({ projectId: theirs, beforeProjectId: null }).expect(404)
    await move({ projectId: mine, beforeProjectId: theirs }).expect(404)
    expect(await listIds('session-b')).toEqual([theirs])
  })

  it('sets, lists and removes a project photo', async () => {
    const id = await createNamed('a')

    const set = await trpcMutation({
      app,
      path: 'projects.setPhoto',
      token: 'session-a',
      input: { projectId: id, data: base64Of([1, 2, 3]) },
    }).expect(200)
    const photoUrl = (dataOf(set.body) as ListedProject).photoUrl ?? ''
    expect(photoUrl.startsWith(`${PHOTO_PUBLIC_URL}/v1/project-photos/`)).toBe(true)
    expect(normalizer.received).toEqual([new Uint8Array([1, 2, 3])])

    const listed = await trpcQuery({ app, path: 'projects.list', token: 'session-a' }).expect(200)
    expect((dataOf(listed.body) as ListedProject[])[0]?.photoUrl).toBe(photoUrl)

    const removed = await trpcMutation({
      app,
      path: 'projects.removePhoto',
      token: 'session-a',
      input: { projectId: id },
    }).expect(200)
    expect((dataOf(removed.body) as ListedProject).photoUrl).toBeNull()
    const file = photoUrl.slice(photoUrl.lastIndexOf('/') + 1)
    expect(store.deleted).toEqual([])
    expect(store.contents.has(projectPhotoPathnameOf(file))).toBe(true)
  })

  it('answers 400 with the reason when the image is refused', async () => {
    const id = await createNamed('a')
    normalizer.rejection = 'the image could not be decoded'

    const response = await trpcMutation({
      app,
      path: 'projects.setPhoto',
      token: 'session-a',
      input: { projectId: id, data: base64Of([1]) },
    }).expect(400)
    expect(errorMessageOf(response.body)).toBe('the image could not be decoded')
  })

  it('refuses an upload one byte over the cap and a photo for a project the caller does not own', async () => {
    const theirs = await createNamed('theirs', 'session-b')
    const oversized = Buffer.from(new Uint8Array(MAX_PROJECT_PHOTO_UPLOAD_BYTES + 1)).toString(
      'base64',
    )

    await trpcMutation({
      app,
      path: 'projects.setPhoto',
      token: 'session-b',
      input: { projectId: theirs, data: oversized },
    }).expect(400)
    await trpcMutation({
      app,
      path: 'projects.setPhoto',
      token: 'session-a',
      input: { projectId: theirs, data: base64Of([1]) },
    }).expect(404)
    expect(normalizer.received).toEqual([])
  })
})
