import { dataPathOf, dataPrefixOf } from '@dltech/atlas-artifacts'
import { describe, expect, test } from 'bun:test'

import { handleRequest } from '../host'
import { UPLOADED_AT, fakeBucketOf, type FakeBucket } from './fake-bucket'
import {
  bucketOf,
  envOf,
  filesOf,
  ID,
  requestOf,
  stubsOf,
  type RequestOptions,
} from './host-fixtures'

type StorageOptions = RequestOptions & { bucket?: FakeBucket }

const storageOf = async ({
  bucket = bucketOf(),
  ...options
}: StorageOptions = {}): Promise<Response> =>
  handleRequest({
    request: requestOf(options),
    env: envOf({ bucket }),
    stubs: stubsOf(),
  })

const VALUE = JSON.stringify({ hello: 'world' })

const keyPath = (key: string): string => `/_atlas/storage?key=${encodeURIComponent(key)}`

const dataBucketOf = (entries: Record<string, string> = {}): FakeBucket => {
  const bucket = bucketOf()
  for (const [key, text] of Object.entries(entries)) {
    bucket.write({ key: dataPathOf({ id: ID, key }), text })
  }
  return bucket
}

describe('artifact data endpoints', () => {
  test('stores a json value and reads it back', async () => {
    const bucket = dataBucketOf()
    const put = await storageOf({
      bucket,
      path: keyPath('greeting'),
      method: 'PUT',
      body: VALUE,
    })

    expect(put.status).toBe(200)
    expect(await put.json()).toEqual({
      key: 'greeting',
      size: VALUE.length,
      updatedAt: UPLOADED_AT.toISOString(),
    })

    const get = await storageOf({ bucket, path: keyPath('greeting') })

    expect(get.status).toBe(200)
    expect(await get.json()).toEqual({
      key: 'greeting',
      value: { hello: 'world' },
      size: VALUE.length,
      updatedAt: UPLOADED_AT.toISOString(),
    })
  })

  test('stores the parsed json, not the request text', async () => {
    const bucket = dataBucketOf()
    await storageOf({
      bucket,
      path: keyPath('spaced'),
      method: 'PUT',
      body: '{ "a" :  1 }',
    })

    expect(bucket.puts).toEqual([dataPathOf({ id: ID, key: 'spaced' })])
    const stored = await bucket.get(dataPathOf({ id: ID, key: 'spaced' }))
    expect(await stored?.text()).toBe('{"a":1}')
  })

  test('keeps a slash inside a key', async () => {
    const bucket = dataBucketOf()
    const response = await storageOf({
      bucket,
      path: keyPath('mood/today'),
      method: 'PUT',
      body: '"happy"',
    })

    expect(response.status).toBe(200)
    expect(bucket.puts).toEqual([dataPathOf({ id: ID, key: 'mood/today' })])
  })

  test('keeps a key that is a dot segment', async () => {
    const bucket = dataBucketOf()

    for (const key of ['.', '..']) {
      const put = await storageOf({ bucket, path: keyPath(key), method: 'PUT', body: `"${key}"` })
      expect(put.status).toBe(200)
      const get = await storageOf({ bucket, path: keyPath(key) })
      expect(get.status).toBe(200)
      expect(await get.json()).toEqual({
        key,
        value: key,
        size: `"${key}"`.length,
        updatedAt: UPLOADED_AT.toISOString(),
      })
    }

    expect(bucket.puts).toEqual([
      dataPathOf({ id: ID, key: '.' }),
      dataPathOf({ id: ID, key: '..' }),
    ])
  })

  test('keeps a key with spaces and unicode', async () => {
    const bucket = dataBucketOf()
    const key = 'café au lait'
    const response = await storageOf({ bucket, path: keyPath(key), method: 'PUT', body: '1' })

    expect(response.status).toBe(200)
    expect(bucket.puts).toEqual([dataPathOf({ id: ID, key })])
    const read = await storageOf({ bucket, path: keyPath(key) })
    expect(await read.json()).toMatchObject({ key, value: 1 })
  })

  test('answers 404 for a key named in the path', async () => {
    const response = await storageOf({ path: '/_atlas/storage/greeting' })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not found' })
  })

  test('answers 400 for an empty key', async () => {
    const response = await storageOf({ path: keyPath(''), method: 'PUT', body: '1' })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'key must not be empty' })
  })

  test('answers 404 for a missing key', async () => {
    const response = await storageOf({ path: keyPath('nothing') })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'no value for that key' })
  })

  test('answers 400 for a body that is not json', async () => {
    const response = await storageOf({
      path: keyPath('broken'),
      method: 'PUT',
      body: '{nope',
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'body must be JSON' })
  })

  test('answers 400 for a key over the limit', async () => {
    const response = await storageOf({
      path: keyPath('k'.repeat(201)),
      method: 'PUT',
      body: '1',
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'key exceeds 200 characters' })
  })

  test('answers 413 for a value over the limit', async () => {
    const value = 'v'.repeat(1024 * 1024)
    const response = await storageOf({
      path: keyPath('huge'),
      method: 'PUT',
      body: JSON.stringify(value),
    })

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({
      error: `value exceeds ${1024 * 1024} bytes`,
    })
  })

  test('deletes a key and reports whether it existed', async () => {
    const bucket = dataBucketOf({ gone: VALUE })
    const first = await storageOf({ bucket, path: keyPath('gone'), method: 'DELETE' })

    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ deleted: true })
    expect(bucket.deletes).toEqual([dataPathOf({ id: ID, key: 'gone' })])

    const second = await storageOf({ bucket, path: keyPath('gone'), method: 'DELETE' })
    expect(await second.json()).toEqual({ deleted: false })
  })

  test('lists every entry of this artifact', async () => {
    const bucket = dataBucketOf({ a: VALUE, b: VALUE })
    bucket.write({ key: `${dataPrefixOf({ id: 'another' })}x`, text: '"other"' })
    const response = await storageOf({ bucket, path: '/_atlas/storage' })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      entries: [
        { key: 'a', size: VALUE.length, updatedAt: UPLOADED_AT.toISOString() },
        { key: 'b', size: VALUE.length, updatedAt: UPLOADED_AT.toISOString() },
      ],
    })
  })

  test('lists a prefix only', async () => {
    const bucket = dataBucketOf({ 'todos/1': VALUE, 'notes/1': VALUE })
    const response = await storageOf({ bucket, path: '/_atlas/storage?prefix=todos/' })

    const body = (await response.json()) as { entries: { key: string }[] }
    expect(body.entries.map((entry) => entry.key)).toEqual(['todos/1'])
  })

  test('pages through more keys than one bucket response holds', async () => {
    const bucket = fakeBucketOf(filesOf(), { pageSize: 1 })
    bucket.write({ key: dataPathOf({ id: ID, key: 'a' }), text: '"a"' })
    bucket.write({ key: dataPathOf({ id: ID, key: 'b' }), text: '"b"' })
    bucket.write({ key: dataPathOf({ id: ID, key: 'c' }), text: '"c"' })

    const response = await storageOf({ bucket, path: '/_atlas/storage' })

    const body = (await response.json()) as { entries: { key: string }[] }
    expect(body.entries.map((entry) => entry.key)).toEqual(['a', 'b', 'c'])
  })

  test('answers no-store on every data response', async () => {
    const response = await storageOf({ path: '/_atlas/storage' })

    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  test('rejects an unsupported method on a key', async () => {
    const response = await storageOf({ path: keyPath('a'), method: 'POST', body: '1' })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD, PUT, DELETE')
  })

  test('rejects a write method on the list endpoint', async () => {
    const response = await storageOf({ path: '/_atlas/storage', method: 'PUT', body: '1' })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
  })

  test('answers 500 when a stored value is not json', async () => {
    const bucket = dataBucketOf({ corrupt: 'not json' })
    const response = await storageOf({ bucket, path: keyPath('corrupt') })

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'the stored value is not JSON' })
  })

  test('serves a page sdk that names a key in the query string', async () => {
    const script = await (await storageOf({ path: '/_atlas/storage.js' })).text()

    expect(script).toContain("root + '?key=' + encodeURIComponent(key)")
    expect(script).not.toContain("root + '/' + encodeURIComponent(key)")
  })
})
