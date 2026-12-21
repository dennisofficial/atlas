import { dataPrefixOf, previewPathOf } from '@dltech/atlas-artifacts'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { FakeArtifactBlobStore } from './artifact-blob-store.fakes'
import { ArtifactsPodService } from './artifacts-pod.service'
import { buildArtifactsApp, DEFAULT_INPUT } from './artifacts.router.fixture'

describe('pod preview upload', () => {
  useTestDatabase()
  it('grants a separate destination for the new version outside the manifest', async () => {
    await seedSessionUsers()
    const blobs = new FakeArtifactBlobStore()
    const app = await buildArtifactsApp({ blobs })
    try {
      const pod = app.get(ArtifactsPodService)
      const owner = { userId: 'user-a', name: 'sample' }
      const { subdomain } = await pod.create(owner)
      const begun = await pod.beginPublish({ ...owner, files: DEFAULT_INPUT.entries })
      const key = previewPathOf({ id: subdomain, version: begun.version })
      expect(begun.previewUploadUrl).toBe(`https://blob.test/put/${key}`)
      expect(begun.uploads.some((upload) => upload.url === begun.previewUploadUrl)).toBe(false)
    } finally {
      await app.close()
    }
  })
})

describe('pod delete', () => {
  useTestDatabase()
  it('deletes an artifact by name with its data and answers what it deleted', async () => {
    await seedSessionUsers()
    const blobs = new FakeArtifactBlobStore()
    const app = await buildArtifactsApp({ blobs })
    try {
      const pod = app.get(ArtifactsPodService)
      const owner = { userId: 'user-a', name: 'stale' }
      const created = await pod.create(owner)
      await pod.create({ userId: 'user-a', name: 'kept' })
      await pod.data.set({ ...owner, key: 'k', value: 1 })

      const deleted = await pod.delete(owner)

      expect(deleted).toEqual(created)
      expect((await pod.list({ userId: 'user-a' })).map((artifact) => artifact.name)).toEqual([
        'kept',
      ])
      expect(await blobs.list({ prefix: dataPrefixOf({ id: created.subdomain }) })).toEqual([])
      await expect(pod.delete(owner)).rejects.toThrow('no artifact named stale')
    } finally {
      await app.close()
    }
  })

  it('refuses a name another user owns', async () => {
    await seedSessionUsers()
    const app = await buildArtifactsApp({ blobs: new FakeArtifactBlobStore() })
    try {
      const pod = app.get(ArtifactsPodService)
      await pod.create({ userId: 'user-a', name: 'mine' })

      await expect(pod.delete({ userId: 'user-b', name: 'mine' })).rejects.toThrow(
        'no artifact named mine',
      )
      expect(await pod.list({ userId: 'user-a' })).toHaveLength(1)
    } finally {
      await app.close()
    }
  })
})
