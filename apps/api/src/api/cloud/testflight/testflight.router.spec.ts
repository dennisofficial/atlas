import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { EnvService } from '../../../_core/config/env/env.service'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import { as, createMiddlewareApp } from '../../../_module/trpc/trpc-middleware.fixture'
import type { FetchLike } from './app-store-connect-client'
import { TestflightRouter } from './testflight.router'
import { TESTFLIGHT_CLOCK, TESTFLIGHT_FETCH, TestflightService } from './testflight.service'

const unusedFetch: FetchLike = async () => {
  throw new Error('no network in specs')
}

describe('TestflightRouter', () => {
  let app: INestApplication
  const latestBuild = (token: string | undefined) => {
    const call = request(app.getHttpServer())
      .get('/v1/trpc/testflight.latestBuild')
      .query({ input: JSON.stringify({}) })
    return token === undefined ? call : call.set(as(token))
  }

  beforeAll(async () => {
    app = await createMiddlewareApp({
      rateLimit: 100_000,
      providers: [
        TestflightRouter,
        TestflightService,
        SessionMiddleware,
        { provide: EnvService, useValue: new EnvService({}) },
        { provide: TESTFLIGHT_FETCH, useValue: unusedFetch },
        { provide: TESTFLIGHT_CLOCK, useValue: () => 0 },
        {
          provide: SESSION_VERIFIER,
          useValue: {
            async verify(req: { headers: { authorization?: string } }) {
              if (req.headers.authorization !== 'Bearer token-a') return null
              return { userId: 'user-a', sessionId: 's', email: '' }
            },
          },
        },
      ],
    })
  })

  afterAll(async () => {
    await app.close()
  })

  it('answers 401 without a session', async () => {
    expect((await latestBuild(undefined)).status).toBe(401)
  })

  it('answers a null build number when App Store Connect is not configured', async () => {
    const response = await latestBuild('token-a')
    expect(response.status).toBe(200)
    expect(response.body.result.data).toEqual({ buildNumber: null })
  })
})
