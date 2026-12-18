import { describe, expect, test } from 'bun:test'

import type { RealtimeRoomNamespace } from '../env'
import { handleRequest } from '../host'
import { handleRealtimeRequest, publishToRoom, roomLookupOf } from '../realtime-http'
import { REALTIME_PATH } from '../realtime-script'
import {
  bucketFor,
  envOf,
  HOST,
  ID,
  loaderOf,
  requestOf,
  stubsFor,
  stubsOf,
  type ServeOptions,
} from './host-fixtures'

const WORKER_ROUTE = { runtime: 'worker', worker: { main: '_worker/worker.js' } } as const

type FakeNamespace = RealtimeRoomNamespace & {
  readonly names: string[]
  readonly requests: Request[]
}

const namespaceOf = ({ response }: { response?: Response } = {}): FakeNamespace => {
  const names: string[] = []
  const requests: Request[] = []
  return {
    names,
    requests,
    idFromName(name) {
      names.push(name)
      return name
    },
    get() {
      return {
        fetch: async (request: Request) => {
          requests.push(request)
          return response ?? new Response(null, { status: 200 })
        },
      }
    },
  }
}

const serve = (options: ServeOptions = {}): Promise<Response> =>
  handleRequest({
    request: requestOf(options),
    env: envOf({ bucket: bucketFor(options) }),
    stubs: stubsFor(options),
  })

const upgradeOf = (room: string): ServeOptions => ({
  path: `${REALTIME_PATH}?room=${encodeURIComponent(room)}`,
  headers: { upgrade: 'websocket' },
})

describe('realtime routing', () => {
  test('sends an upgrade request to the room of the subdomain', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(upgradeOf('game-abc')),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(200)
    expect(stubs.roomArgs).toEqual([{ subdomain: ID, room: 'game-abc' }])
  })

  test('runs before worker dispatch for a worker artifact', async () => {
    const loader = loaderOf()
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(upgradeOf('game-abc')),
      env: envOf({ bucket: bucketFor({ route: WORKER_ROUTE }), loader }),
      stubs,
    })

    expect(response.status).toBe(200)
    expect(loader.ids).toEqual([])
    expect(stubs.roomArgs).toHaveLength(1)
  })

  test('answers 426 without an upgrade header', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf({ path: `${REALTIME_PATH}?room=game-abc` }),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(426)
    expect(await response.json()).toEqual({ error: 'websocket upgrade required' })
    expect(response.headers.get('upgrade')).toBe('websocket')
    expect(stubs.roomArgs).toEqual([])
  })

  test('answers 400 without a room', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf({ path: REALTIME_PATH, headers: { upgrade: 'websocket' } }),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'room is required' })
    expect(stubs.roomArgs).toEqual([])
  })

  test('answers 400 for a room over 200 characters', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(upgradeOf('a'.repeat(201))),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'room exceeds 200 characters' })
    expect(stubs.roomArgs).toEqual([])
  })

  test('answers 405 for a non-get request', async () => {
    const response = await serve({
      path: `${REALTIME_PATH}?room=game-abc`,
      method: 'POST',
      headers: { upgrade: 'websocket' },
    })

    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET')
  })

  test('answers a json 404 for an unknown artifact', async () => {
    const response = await serve({ ...upgradeOf('game-abc'), route: null })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'artifact not found' })
  })

  test('answers 503 when no room namespace is bound', async () => {
    const response = await handleRealtimeRequest({
      request: requestOf(upgradeOf('game-abc')),
      subdomain: ID,
      roomOf: roomLookupOf({}),
    })

    expect(response?.status).toBe(503)
    expect(await response?.json()).toEqual({ error: 'realtime is not configured' })
  })

  test('passes the room to the stub from the bound namespace', async () => {
    const namespace = namespaceOf()
    const response = await handleRealtimeRequest({
      request: requestOf(upgradeOf('lobby')),
      subdomain: ID,
      roomOf: roomLookupOf({ ROOMS: namespace }),
    })

    expect(response?.status).toBe(200)
    expect(namespace.names).toEqual([`${ID}:lobby`])
    expect(namespace.requests).toHaveLength(1)
  })

  test('separates the same room name across artifacts', async () => {
    const namespace = namespaceOf()
    const roomOf = roomLookupOf({ ROOMS: namespace })
    await handleRealtimeRequest({
      request: requestOf(upgradeOf('lobby')),
      subdomain: 'one',
      roomOf,
    })
    await handleRealtimeRequest({
      request: requestOf(upgradeOf('lobby')),
      subdomain: 'two',
      roomOf,
    })

    expect(namespace.names).toEqual(['one:lobby', 'two:lobby'])
  })

  test('ignores any other atlas path', async () => {
    const response = await handleRealtimeRequest({
      request: requestOf({ path: '/_atlas/storage' }),
      subdomain: ID,
      roomOf: roomLookupOf({}),
    })

    expect(response).toBeNull()
  })
})

describe('realtime origin', () => {
  const withOrigin = (origin: string): ServeOptions => ({
    ...upgradeOf('game-abc'),
    headers: { upgrade: 'websocket', origin },
  })

  test('accepts the artifact origin', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(withOrigin(`https://${HOST}`)),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(200)
    expect(stubs.roomArgs).toHaveLength(1)
  })

  test('accepts a request without an origin', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(upgradeOf('game-abc')),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(200)
    expect(stubs.roomArgs).toHaveLength(1)
  })

  test('refuses another site with 403 and never reaches the room', async () => {
    const stubs = stubsOf()
    const response = await handleRequest({
      request: requestOf(withOrigin('https://evil.example')),
      env: envOf({ bucket: bucketFor() }),
      stubs,
    })

    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: 'request origin does not match the artifact' })
    expect(stubs.roomArgs).toEqual([])
  })

  test('refuses a null origin', async () => {
    const response = await serve(withOrigin('null'))

    expect(response.status).toBe(403)
  })
})

describe('worker publish', () => {
  test('posts the serialized value to the room', async () => {
    const namespace = namespaceOf({
      response: new Response(JSON.stringify({ delivered: 2 })),
    })
    const result = await publishToRoom({
      roomOf: roomLookupOf({ ROOMS: namespace }),
      subdomain: ID,
      room: 'game-abc',
      data: { type: 'moved', version: 7 },
    })

    expect(result).toEqual({ delivered: 2 })
    expect(namespace.names).toEqual([`${ID}:game-abc`])
    const request = namespace.requests[0]
    if (request === undefined) throw new Error('no publish request')
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/publish')
    expect(await request.text()).toBe('{"type":"moved","version":7}')
  })

  test('refuses a value over 64 KiB', async () => {
    const namespace = namespaceOf()
    const publish = publishToRoom({
      roomOf: roomLookupOf({ ROOMS: namespace }),
      subdomain: ID,
      room: 'game-abc',
      data: 'a'.repeat(64 * 1024),
    })

    await expect(publish).rejects.toThrow('value exceeds 65536 bytes')
    expect(namespace.requests).toEqual([])
  })

  test('refuses a room name over 200 characters', async () => {
    const publish = publishToRoom({
      roomOf: roomLookupOf({ ROOMS: namespaceOf() }),
      subdomain: ID,
      room: 'a'.repeat(201),
      data: 1,
    })

    await expect(publish).rejects.toThrow('room exceeds 200 characters')
  })

  test('refuses when no room namespace is bound', async () => {
    const publish = publishToRoom({
      roomOf: roomLookupOf({}),
      subdomain: ID,
      room: 'game-abc',
      data: 1,
    })

    await expect(publish).rejects.toThrow('realtime is not configured')
  })

  test('throws when the room refuses the publish', async () => {
    const namespace = namespaceOf({ response: new Response(null, { status: 500 }) })
    const publish = publishToRoom({
      roomOf: roomLookupOf({ ROOMS: namespace }),
      subdomain: ID,
      room: 'game-abc',
      data: 1,
    })

    await expect(publish).rejects.toThrow('realtime publish failed (500)')
  })
})
