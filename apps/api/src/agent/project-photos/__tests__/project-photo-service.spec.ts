import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { projectPhotoPathnameOf } from '@dltech/atlas-media'
import { FakeImageNormalizer, FakeMediaStore } from '@dltech/atlas-media/testing'
import { beforeEach, describe, expect, it } from 'bun:test'

import { ProjectPhotoService, ProjectPhotoStorageMissingError } from '../project-photo-service'

const USER = 'user-photo'
const PUBLIC_URL = 'https://api.test'

const testDb = useTestDatabase()

const fileOfUrl = (url: string): string => url.slice(`${PUBLIC_URL}/v1/project-photos/`.length)

describe('ProjectPhotoService', () => {
  let store: FakeMediaStore
  let service: ProjectPhotoService

  const seedProject = async (name: string): Promise<string> => {
    const row = await testDb().db.orm.public.Project.create({ name, ownerUserId: USER })
    return row.id
  }

  const photoFileOf = async (id: string) =>
    (await testDb().db.orm.public.Project.first({ id }))?.photoFile ?? null

  beforeEach(async () => {
    await seedUser({ db: testDb().db, id: USER })
    store = new FakeMediaStore()
    service = new ProjectPhotoService({
      db: testDb().db,
      media: store,
      normalizer: new FakeImageNormalizer(),
      publicUrl: PUBLIC_URL,
    })
  })

  it('stores the normalised photo, records its file and serves its bytes', async () => {
    const id = await seedProject('atlas')

    const { photoUrl } = await service.set({ projectId: id, bytes: new Uint8Array([1, 2]) })

    const file = fileOfUrl(photoUrl)
    expect(await photoFileOf(id)).toBe(file)
    expect(service.urlOf(file)).toBe(photoUrl)
    expect(await service.bytesOf(file)).toEqual(store.contents.get(projectPhotoPathnameOf(file)))
  })

  it('keeps the replaced blob', async () => {
    const id = await seedProject('atlas')
    const first = fileOfUrl(
      (await service.set({ projectId: id, bytes: new Uint8Array([1]) })).photoUrl,
    )

    await service.set({ projectId: id, bytes: new Uint8Array([2]) })

    expect(store.deleted).toEqual([])
    expect(await service.bytesOf(first)).toBeDefined()
  })

  it('clears the project photo on remove and keeps the blob', async () => {
    const id = await seedProject('atlas')
    const file = fileOfUrl(
      (await service.set({ projectId: id, bytes: new Uint8Array([7]) })).photoUrl,
    )

    await service.remove({ projectId: id })

    expect(await photoFileOf(id)).toBeNull()
    expect(store.deleted).toEqual([])
    expect(await service.bytesOf(file)).toBeDefined()
  })

  it('does nothing when removing a photo the project does not have', async () => {
    const id = await seedProject('atlas')
    await service.remove({ projectId: id })
    expect(store.deleted).toEqual([])
  })

  it('serves nothing for a name that is not a photo file', async () => {
    expect(await service.bytesOf('../secret.webp')).toBeUndefined()
    expect(service.urlOf(null)).toBeNull()
  })

  it('refuses to store a photo without image storage', async () => {
    const id = await seedProject('atlas')
    const bare = new ProjectPhotoService({
      db: testDb().db,
      media: undefined,
      normalizer: new FakeImageNormalizer(),
      publicUrl: PUBLIC_URL,
    })
    await expect(bare.set({ projectId: id, bytes: new Uint8Array([1]) })).rejects.toBeInstanceOf(
      ProjectPhotoStorageMissingError,
    )
  })
})
