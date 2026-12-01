import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import type { INestApplication } from '@nestjs/common'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import request from 'supertest'
import { EnvService } from '../../_core/config/env/env.service'
import {
  IDENTITY_CONFIRMATIONS,
  IDENTITY_CONFIRMATION_EMAIL,
} from '../../_core/ports/identity-confirmation'
import { SESSION_VERIFIER } from '../../_core/ports/session-verifier'
import { SecretCipherService } from '../../_lib/crypto/secret-cipher.service'
import type { IEmailMessage } from '../../_lib/email/email-sender'
import { SessionMiddleware } from '../../_module/session/session.middleware'
import {
  createMiddlewareApp,
  UNTHROTTLED_RATE_LIMIT,
} from '../../_module/trpc/trpc-middleware.fixture'
import { IdentityConfirmationRouter } from '../platform/auth/identity-confirmation.router'
import { IdentityConfirmationService } from '../platform/auth/identity-confirmation.service'
import { SecretsRouter } from './secrets/secrets.router'
import { SecretsService } from './secrets/secrets.service'

const TOKEN = 'session-a'
const USER = 'user-a'
const SESSION = 'ses-a'
const EMAIL = `${USER}@test.local`
const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const codeFrom = (message: IEmailMessage): string => {
  const code = message.text.split('\n').find((line) => /^\d{6}$/.test(line))
  if (code === undefined) throw new Error('no code in email')
  return code
}

describe('identityConfirmation router', () => {
  useTestDatabase()
  const sent: IEmailMessage[] = []
  let app: INestApplication

  const query = ({ procedure, input }: { procedure: string; input?: object }) => {
    const call = request(app.getHttpServer()).get(`/v1/trpc/${procedure}`)
    const withInput = input === undefined ? call : call.query({ input: JSON.stringify(input) })
    return withInput.set({ authorization: `Bearer ${TOKEN}` })
  }
  const mutate = ({ procedure, input }: { procedure: string; input?: object }) => {
    const call = request(app.getHttpServer())
      .post(`/v1/trpc/${procedure}`)
      .set({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' })
    return input === undefined ? call : call.send(input)
  }
  const sendCode = async (): Promise<string> => {
    await mutate({ procedure: 'identityConfirmation.sendEmailCode' }).expect(200)
    const message = sent.at(-1)
    if (message === undefined) throw new Error('nothing sent')
    return codeFrom(message)
  }

  beforeAll(async () => {
    app = await createMiddlewareApp({
      rateLimit: UNTHROTTLED_RATE_LIMIT,
      providers: [
        IdentityConfirmationRouter,
        IdentityConfirmationService,
        SecretsRouter,
        SecretsService,
        SessionMiddleware,
        { provide: IDENTITY_CONFIRMATIONS, useExisting: IdentityConfirmationService },
        {
          provide: IDENTITY_CONFIRMATION_EMAIL,
          useValue: async (message: IEmailMessage) => {
            sent.push(message)
            return { id: `mail-${sent.length}` }
          },
        },
        {
          provide: SecretCipherService,
          useValue: new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY })),
        },
        {
          provide: SESSION_VERIFIER,
          useValue: {
            async verify(req: { headers: { authorization?: string } }) {
              if (req.headers.authorization !== `Bearer ${TOKEN}`) return null
              return {
                userId: USER,
                sessionId: SESSION,
                email: EMAIL,
                sessionCreatedAt: new Date(),
              }
            },
          },
        },
      ],
    })
  })

  beforeEach(async () => {
    sent.length = 0
    await seedUser({ db, id: USER })
  })

  afterAll(async () => {
    await app.close()
  })

  it('answers the methods from the authenticated account', async () => {
    const reply = await query({ procedure: 'identityConfirmation.methods' }).expect(200)

    expect(reply.body.result.data).toEqual({ password: false, emailCode: true, email: EMAIL })
  })

  it('sends a code and confirms the current session', async () => {
    const code = await sendCode()
    const reply = await mutate({
      procedure: 'identityConfirmation.confirm',
      input: { method: 'email-code', code },
    }).expect(200)

    expect(reply.body.result.data).toEqual({ confirmed: true })
  })

  it('rejects a malformed code in the schema', async () => {
    await mutate({
      procedure: 'identityConfirmation.confirm',
      input: { method: 'email-code', code: '12' },
    }).expect(400)
  })

  it('rejects a method that does not match the input shape', async () => {
    await mutate({
      procedure: 'identityConfirmation.confirm',
      input: { method: 'password', password: 'x', code: '123456' },
    }).expect(400)
  })

  it('turns a reveal away with REAUTH_REQUIRED until the same session confirms', async () => {
    await mutate({
      procedure: 'secrets.set',
      input: { name: 'OPENAI_KEY', value: 'sk-1' },
    }).expect(200)

    const denied = await query({
      procedure: 'secrets.reveal',
      input: { name: 'OPENAI_KEY' },
    }).expect(403)
    expect(denied.text).toContain('REAUTH_REQUIRED')
    expect(denied.text).not.toContain('sk-1')

    const code = await sendCode()
    await mutate({
      procedure: 'identityConfirmation.confirm',
      input: { method: 'email-code', code },
    }).expect(200)
    const revealed = await query({
      procedure: 'secrets.reveal',
      input: { name: 'OPENAI_KEY' },
    }).expect(200)
    expect(revealed.body.result.data).toEqual({ value: 'sk-1' })
  })
})
