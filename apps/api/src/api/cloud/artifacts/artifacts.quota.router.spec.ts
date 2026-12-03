import type { INestApplication } from '@nestjs/common'
import { MAX_BYTES_PER_USER, MAX_BYTES_PER_VERSION } from '@dltech/atlas-artifacts'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { afterEach, beforeEach, describe, it } from 'bun:test'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { trpcMutation } from '../session-trpc-test-app'
import { FakeArtifactBlobStore } from './artifact-blob-store.fakes'
import { buildArtifactsApp, createArtifact, OWNER } from './artifacts.router.fixture'

const fullVersion = {
  path: 'index.html',
  tree: 'src' as const,
  sha256: 'c'.repeat(64),
  size: MAX_BYTES_PER_VERSION,
  type: 'text/html',
}

const versionsThatFit = Math.floor(MAX_BYTES_PER_USER / (2 * MAX_BYTES_PER_VERSION))

describe('ArtifactsRouter per-user ceiling', () => {
  useTestDatabase()
  let app: INestApplication
  const blobs = new FakeArtifactBlobStore()

  const begin = (subdomain: string) =>
    trpcMutation({
      app,
      path: 'artifacts.beginPublish',
      token: OWNER,
      input: { subdomain, entries: [fullVersion] },
    })

  beforeEach(async () => {
    await seedSessionUsers()
    blobs.reset()
    app = await buildArtifactsApp({ blobs })
  })

  afterEach(() => app.close())

  it('counts a source-only push twice and refuses the one past the ceiling', async () => {
    const artifact = await createArtifact({ app, name: 'bulk' })
    for (let index = 0; index < versionsThatFit; index++) {
      await begin(artifact.subdomain).expect(200)
    }
    await begin(artifact.subdomain).expect(400)
  })
})
