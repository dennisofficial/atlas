import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { DICTATION_MODEL, DICTATION_NEEDS_GATEWAY_KEY_CODE } from '@dltech/atlas-wire'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import { as } from '../../../_module/trpc/trpc-middleware.fixture'
import {
  createDictationApp,
  MINTED,
  recordingMinter,
  seedGatewayKey,
  type MintCall,
} from './dictation.router.fixture'

const USERS: Record<string, string> = { 'token-a': 'user-a', 'token-b': 'user-b' }

describe('DictationRouter', () => {
  useTestDatabase()
  let app: INestApplication
  const calls: MintCall[] = []
  const url = (procedure: string) => `/v1/trpc/dictation.${procedure}`
  const availability = (token: string | undefined) => {
    const call = request(app.getHttpServer())
      .get(url('availability'))
      .query({ input: JSON.stringify({}) })
    return token === undefined ? call : call.set(as(token))
  }
  const mintToken = (token: string | undefined) => {
    const call = request(app.getHttpServer()).post(url('token'))
    return (token === undefined ? call : call.set(as(token))).send({})
  }

  beforeAll(async () => {
    app = await createDictationApp({ users: USERS, mint: recordingMinter(calls) })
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
    expect((await mintToken(undefined)).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('reports dictation available only to a caller with a gateway key', async () => {
    expect((await availability('token-a')).body.result.data).toEqual({ available: true })
    expect((await availability('token-b')).body.result.data).toEqual({ available: false })
  })

  it('mints with the caller own key', async () => {
    const reply = await mintToken('token-a')

    expect(reply.status).toBe(200)
    expect(reply.body.result.data).toEqual({ ...MINTED, model: DICTATION_MODEL })
    expect(calls).toEqual([{ apiKey: 'key-of-user-a', model: DICTATION_MODEL }])
  })

  it('refuses a caller with no gateway key as a precondition failure', async () => {
    const reply = await mintToken('token-b')

    expect(reply.status).toBe(412)
    expect(reply.body.error.data.code).toBe('PRECONDITION_FAILED')
    expect(JSON.stringify(reply.body.error)).toContain(DICTATION_NEEDS_GATEWAY_KEY_CODE)
    expect(calls).toEqual([])
  })
})
