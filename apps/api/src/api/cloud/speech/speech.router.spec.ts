import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { SPEECH_NEEDS_GATEWAY_KEY_CODE } from '@dltech/atlas-wire'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { as } from '../../../_module/trpc/trpc-middleware.fixture'
import {
  createSpeechApp,
  recordingSynthesizer,
  seedGatewayKey,
  type SynthesizeCall,
} from './speech.router.fixture'

const USERS: Record<string, string> = { 'token-a': 'user-a', 'token-b': 'user-b' }

describe('SpeechRouter', () => {
  useTestDatabase()
  let app: INestApplication
  const calls: SynthesizeCall[] = []
  const url = (procedure: string) => `/v1/trpc/speech.${procedure}`
  const availability = (token: string | undefined) => {
    const call = request(app.getHttpServer())
      .get(url('availability'))
      .query({ input: JSON.stringify({}) })
    return token === undefined ? call : call.set(as(token))
  }
  const synthesize = (token: string | undefined, body: Record<string, unknown>) => {
    const call = request(app.getHttpServer()).post(url('synthesize'))
    return (token === undefined ? call : call.set(as(token))).send(body)
  }

  beforeAll(async () => {
    app = await createSpeechApp({ users: USERS, synthesize: recordingSynthesizer(calls) })
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(async () => {
    calls.length = 0
    for (const id of ['user-a', 'user-b']) await seedUser({ db, id })
    await seedGatewayKey({ userId: 'user-a', apiKey: 'key-of-user-a' })
  })

  it('answers 401 without a session', async () => {
    expect((await availability(undefined)).status).toBe(401)
    expect((await synthesize(undefined, { text: 'hi', voice: 'harper' })).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('reports availability only to a caller with a gateway key', async () => {
    expect((await availability('token-a')).body.result.data).toEqual({ available: true })
    expect((await availability('token-b')).body.result.data).toEqual({ available: false })
  })

  it('synthesizes with the caller own key and reports it was not cached', async () => {
    const reply = await synthesize('token-a', { text: 'Hello there.', voice: 'harper' })

    expect(reply.status).toBe(200)
    expect(reply.body.result.data).toEqual({
      url: expect.stringContaining('speech/user-a/'),
      cached: false,
    })
    expect(calls).toEqual([
      {
        apiKey: 'key-of-user-a',
        model: 'microsoft/mai-voice-2.1-flash',
        voice: 'en-US-Harper',
        text: 'Hello there.',
      },
    ])
  })

  it('answers a second identical request from the cache', async () => {
    await synthesize('token-a', { text: 'Cached on the first call.', voice: 'harper' })
    const reply = await synthesize('token-a', {
      text: 'Cached on the first call.',
      voice: 'harper',
    })

    expect(reply.body.result.data.cached).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('refuses a caller with no gateway key as a precondition failure', async () => {
    const reply = await synthesize('token-b', { text: 'Hello there.', voice: 'harper' })

    expect(reply.status).toBe(412)
    expect(JSON.stringify(reply.body.error)).toContain(SPEECH_NEEDS_GATEWAY_KEY_CODE)
    expect(calls).toEqual([])
  })

  it('rejects text past the limit and an unknown voice', async () => {
    const tooLong = await synthesize('token-a', { text: 'x'.repeat(1501), voice: 'harper' })
    const unknownVoice = await synthesize('token-a', { text: 'hi', voice: 'nope' })

    expect(tooLong.status).toBe(400)
    expect(unknownVoice.status).toBe(400)
  })
})
