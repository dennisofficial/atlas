import { previewPathOf } from '@dltech/atlas-artifacts'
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
