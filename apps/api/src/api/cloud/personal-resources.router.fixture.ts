import { type INestApplication, type Provider } from '@nestjs/common'
import request from 'supertest'
import { EnvService } from '../../_core/config/env/env.service'
import { IDENTITY_CONFIRMATIONS } from '../../_core/ports/identity-confirmation'
import { SESSION_VERIFIER } from '../../_core/ports/session-verifier'
import { SecretCipherService } from '../../_lib/crypto/secret-cipher.service'
import { SessionMiddleware } from '../../_module/session/session.middleware'
import {
  as,
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../_module/trpc/trpc-middleware.fixture'
const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const STALE_PREFIX = 'stale:'

const CONFIRMED_PREFIX = 'confirmed:'

const CONFIRMED_SESSION_ID = 'ses-confirmed'

const SESSIONS: Record<string, string> = {
  'session-a': 'user-a',
  'session-b': 'user-b',
  'session-c': 'user-c',
}
export const cipher = new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY }))

const bearerOf = (req: { headers: { authorization?: string } }): string =>
  (req.headers.authorization ?? '').replace(/^Bearer /i, '')

export const createPersonalApp = (providers: Provider[]): Promise<INestApplication> =>
  createMiddlewareApp({
    rateLimit: UNTHROTTLED_RATE_LIMIT,
    providers: [
      ...providers,
      SessionMiddleware,
      SessionMiddleware,
      { provide: SecretCipherService, useValue: cipher },
      {
        provide: IDENTITY_CONFIRMATIONS,
        useValue: {
          async recentlyConfirmed({ auth }: { auth: { sessionId: string } }) {
            return auth.sessionId === CONFIRMED_SESSION_ID
          },
        },
      },
      {
        provide: SESSION_VERIFIER,
        useValue: {
          async verify(req: { headers: { authorization?: string } }) {
            const token = bearerOf(req)
            const stale = token.startsWith(STALE_PREFIX)
            const confirmed = token.startsWith(CONFIRMED_PREFIX)
            const key = stale
              ? token.slice(STALE_PREFIX.length)
              : confirmed
                ? token.slice(CONFIRMED_PREFIX.length)
                : token
            const userId = SESSIONS[key]
            if (userId === undefined) return null
            return {
              userId,
              sessionId: confirmed ? CONFIRMED_SESSION_ID : 'ses',
              email: '',
              sessionCreatedAt: new Date(),
            }
          },
        },
      },
    ],
  })

type Call = {
  app: INestApplication
  procedure: string
  token?: string | undefined
  input?: object | undefined
}

export const trpcQuery = ({ app, procedure, token, input }: Call) => {
  const call = request(app.getHttpServer()).get(`/v1/trpc/${procedure}`)
  const withInput = input === undefined ? call : call.query({ input: JSON.stringify(input) })
  return token === undefined ? withInput : withInput.set(as(token))
}

export const trpcMutate = ({ app, procedure, token, input }: Call) => {
  const call = request(app.getHttpServer()).post(`/v1/trpc/${procedure}`)
  const authed = token === undefined ? call : call.set(as(token))
  return input === undefined ? authed : authed.send(input)
}
