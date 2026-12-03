import type { INestApplication } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ARTIFACT_SUBDOMAIN_PATTERN } from '@dltech/atlas-wire'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { trpcMutation } from '../session-trpc-test-app'
import { FakeArtifactBlobStore } from './artifact-blob-store.fakes'
import {
  ARTIFACT_DOMAIN,
  beginPublish,
  buildArtifactsApp,
  createArtifact,
  DEFAULT_INPUT,
  DIST_INDEX,
  OWNER,
  publishArtifact,
  subdomainOf,
  withSubdomain,
} from './artifacts.router.fixture'

describe('ArtifactsRouter', () => {
  useTestDatabase()
  let app: INestApplication
  const blobs = new FakeArtifactBlobStore()

  const begin = (token: string, input: unknown = DEFAULT_INPUT) =>
    trpcMutation({ app, path: 'artifacts.beginPublish', token, input })

  const presignsOf = (subdomain: string): string[] =>
    blobs.requestedUploads.filter((pathname) => pathname.includes(subdomain))

  beforeEach(async () => {
    await seedSessionUsers()
    blobs.reset()
    app = await buildArtifactsApp({ blobs })
  })

  afterEach(() => app.close())

  describe('artifacts.create', () => {
    const create = (token: string, name: string) =>
      trpcMutation({ app, path: 'artifacts.create', token, input: { name } })

    it('mints an artifact with a random subdomain and a building status', async () => {
      const created = await createArtifact({ app, name: 'demo-app' })

      expect(created.name).toBe('demo-app')
      expect(created.status).toBe('building')
      expect(created.subdomain).toMatch(ARTIFACT_SUBDOMAIN_PATTERN)
      expect(created.url).toBe(`https://${created.subdomain}.${ARTIFACT_DOMAIN}`)
    })

    it('refuses a second artifact with the same name for the same user', async () => {
      await createArtifact({ app, name: 'demo' })
      const refused = await create(OWNER, 'demo')

      expect(refused.status).toBe(409)
      expect(JSON.stringify(refused.body)).toContain(
        'an artifact named demo already exists; pull it with artifact_pull',
      )
    })

    it('keeps names unique per user, not across users', async () => {
      await createArtifact({ app, name: 'demo' })
      expect((await create('session-b', 'demo')).status).toBe(200)
    })

    it('refuses a name that is not a slug', async () => {
      expect((await create(OWNER, 'Demo App')).status).toBe(400)
    })
  })

  describe('artifacts.beginPublish', () => {
    it('presigns every source file into both trees when the push has no output', async () => {
      const granted = await beginPublish({ app })
      const subdomain = await subdomainOf(granted.artifactId)

      expect(granted.version).toBe(1)
      expect(granted.uploads.map((upload) => `${upload.tree}/${upload.path}`).sort()).toEqual([
        'dist/app.css',
        'dist/index.html',
        'src/app.css',
        'src/index.html',
      ])
      expect(presignsOf(subdomain).sort()).toEqual([
        `artifacts/${subdomain}/_route/v1/app.css`,
        `artifacts/${subdomain}/_route/v1/index.html`,
        `artifacts/${subdomain}/_source/v1/app.css`,
        `artifacts/${subdomain}/_source/v1/index.html`,
      ])
      const source = granted.uploads.find((upload) => upload.tree === 'src')
      const mirror = granted.uploads.find((upload) => upload.tree === 'dist')
      expect(mirror?.sha256).toBe(source?.sha256)
    })

    it('presigns only the dist files into the route tree when the push carries output', async () => {
      const granted = await beginPublish({
        app,
        input: { name: 'built', entries: [DEFAULT_INPUT.entries[0], DIST_INDEX] },
      })
      const subdomain = await subdomainOf(granted.artifactId)

      expect(presignsOf(subdomain).sort()).toEqual([
        `artifacts/${subdomain}/_route/v1/index.html`,
        `artifacts/${subdomain}/_source/v1/index.html`,
      ])
    })

    it('rejects an over-limit publish and a path outside the tree', async () => {
      const many = Array.from({ length: 2001 }, (_, index) => ({
        ...DEFAULT_INPUT.entries[0],
        path: `file-${index}.html`,
      }))

      expect((await begin(OWNER, { name: 'big', entries: many })).status).toBe(400)
      expect(
        (
          await begin(OWNER, {
            name: 'bad',
            entries: [{ ...DEFAULT_INPUT.entries[0], path: '../secret' }],
          })
        ).status,
      ).toBe(400)
      expect(await db.orm.public.ArtifactVersion.where((row) => row.id.neq('')).all()).toHaveLength(
        0,
      )
    })

    it("rejects an unknown subdomain and another user's subdomain", async () => {
      const published = await publishArtifact({ app, blobs })

      expect((await begin(OWNER, withSubdomain('missing'))).status).toBe(404)
      expect((await begin('session-b', withSubdomain(published.subdomain))).status).toBe(404)
    })

    it('requires a bearer', async () => {
      await trpcMutation({
        app,
        path: 'artifacts.beginPublish',
        input: { subdomain: 'whatever', entries: DEFAULT_INPUT.entries },
      }).expect(401)
    })

    it('requires the subdomain of an existing artifact', async () => {
      const response = await trpcMutation({
        app,
        path: 'artifacts.beginPublish',
        token: OWNER,
        input: { entries: DEFAULT_INPUT.entries },
      })
      expect(response.status).toBe(400)
    })
  })
})
