import type { INestApplication } from '@nestjs/common'
import { dataPrefixOf } from '@dltech/atlas-artifacts'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import {
  artifactDataGetOutputSchema,
  artifactDataListOutputSchema,
  artifactDataSetOutputSchema,
} from '@dltech/atlas-wire'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { dataOf, trpcMutation, trpcQuery } from '../session-trpc-test-app'
import { FakeArtifactBlobStore } from './artifact-blob-store.fakes'
import {
  buildArtifactsApp,
  createArtifact,
  OWNER,
  publishArtifact,
  withSubdomain,
} from './artifacts.router.fixture'

describe('ArtifactsRouter data', () => {
  useTestDatabase()
  let app: INestApplication
  const blobs = new FakeArtifactBlobStore()

  const set = (token: string, input: unknown) =>
    trpcMutation({ app, path: 'artifacts.dataSet', token, input })
  const get = (token: string, input: unknown) =>
    trpcQuery({ app, path: 'artifacts.dataGet', token, input })
  const list = (token: string, input: unknown) =>
    trpcQuery({ app, path: 'artifacts.dataList', token, input })
  const remove = (token: string, input: unknown) =>
    trpcMutation({ app, path: 'artifacts.dataDelete', token, input })

  beforeEach(async () => {
    await seedSessionUsers()
    blobs.reset()
    app = await buildArtifactsApp({ blobs })
  })

  afterEach(() => app.close())

  const published = async () => await publishArtifact({ app, blobs })

  it('round trips a JSON value through set and get', async () => {
    const artifact = await published()
    const subdomain = artifact.subdomain
    const value = { title: 'hello', count: 2, tags: ['a'] }

    const written = artifactDataSetOutputSchema.parse(
      dataOf((await set(OWNER, { subdomain, key: 'settings', value })).body),
    )
    expect(written.entry.key).toBe('settings')

    const read = artifactDataGetOutputSchema.parse(
      dataOf((await get(OWNER, { subdomain, key: 'settings' })).body),
    )
    expect(read.entry).toMatchObject({ key: 'settings', value })
    expect(read.entry?.size).toBe(Buffer.byteLength(JSON.stringify(value)))
    expect(read.entry?.updatedAt).toEqual(expect.any(String))
  })

  it('answers null for a key it does not hold', async () => {
    const artifact = await published()
    const read = artifactDataGetOutputSchema.parse(
      dataOf((await get(OWNER, { subdomain: artifact.subdomain, key: 'missing' })).body),
    )
    expect(read.entry).toBeNull()
  })

  it('lists every key, sorted, and only the ones under a prefix', async () => {
    const artifact = await published()
    const subdomain = artifact.subdomain
    for (const key of ['b', 'a', 'cart/b', 'cart/a']) {
      await set(OWNER, { subdomain, key, value: key }).expect(200)
    }

    const all = artifactDataListOutputSchema.parse(dataOf((await list(OWNER, { subdomain })).body))
    expect(all.entries.map((entry) => entry.key)).toEqual(['a', 'b', 'cart/a', 'cart/b'])

    const prefixed = artifactDataListOutputSchema.parse(
      dataOf((await list(OWNER, { subdomain, prefix: 'cart/' })).body),
    )
    expect(prefixed.entries.map((entry) => entry.key)).toEqual(['cart/a', 'cart/b'])
  })

  it('deletes a key once and reports the second delete as gone', async () => {
    const artifact = await published()
    const subdomain = artifact.subdomain
    await set(OWNER, { subdomain, key: 'once', value: 1 }).expect(200)

    expect(dataOf((await remove(OWNER, { subdomain, key: 'once' })).body)).toEqual({
      deleted: true,
    })
    expect(dataOf((await remove(OWNER, { subdomain, key: 'once' })).body)).toEqual({
      deleted: false,
    })
    expect(
      artifactDataGetOutputSchema.parse(dataOf((await get(OWNER, { subdomain, key: 'once' })).body))
        .entry,
    ).toBeNull()
  })

  it('refuses a value over one mebibyte', async () => {
    const artifact = await published()
    const written = await set(OWNER, {
      subdomain: artifact.subdomain,
      key: 'huge',
      value: 'x'.repeat(1024 * 1024 + 1),
    })

    expect(written.status).toBe(400)
    expect(await blobs.list({ prefix: dataPrefixOf({ id: artifact.subdomain }) })).toEqual([])
  })

  it("answers 404 for another user's artifact", async () => {
    const artifact = await published()

    expect(
      (await set('session-b', { subdomain: artifact.subdomain, key: 'k', value: 1 })).status,
    ).toBe(404)
    expect((await get('session-b', { subdomain: artifact.subdomain, key: 'k' })).status).toBe(404)
    expect((await list('session-b', { subdomain: artifact.subdomain })).status).toBe(404)
    expect((await remove('session-b', { subdomain: artifact.subdomain, key: 'k' })).status).toBe(
      404,
    )
  })

  it('keeps the data across a later publish', async () => {
    const artifact = await published()
    await set(OWNER, { subdomain: artifact.subdomain, key: 'kept', value: 7 }).expect(200)

    await publishArtifact({ app, blobs, input: withSubdomain(artifact.subdomain) })

    const read = artifactDataGetOutputSchema.parse(
      dataOf((await get(OWNER, { subdomain: artifact.subdomain, key: 'kept' })).body),
    )
    expect(read.entry?.value).toBe(7)
  })

  it('removes the data when the artifact is unpublished', async () => {
    const artifact = await published()
    await set(OWNER, { subdomain: artifact.subdomain, key: 'gone', value: 1 }).expect(200)

    await trpcMutation({
      app,
      path: 'artifacts.unpublish',
      token: OWNER,
      input: { subdomain: artifact.subdomain },
    }).expect(200)

    expect(await blobs.list({ prefix: dataPrefixOf({ id: artifact.subdomain }) })).toEqual([])
  })

  it('works on an artifact that has never published', async () => {
    const artifact = await createArtifact({ app, name: 'fresh' })

    await set(OWNER, { subdomain: artifact.subdomain, key: 'k', value: true }).expect(200)
    expect(
      artifactDataGetOutputSchema.parse(
        dataOf((await get(OWNER, { subdomain: artifact.subdomain, key: 'k' })).body),
      ).entry?.value,
    ).toBe(true)
  })
})
