import { db } from '@dltech/atlas-db'
import type { INestApplication } from '@nestjs/common'

import { EnvService } from '../../../_core/config/env/env.service'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import { createMiddlewareApp } from '../../../_module/trpc/trpc-middleware.fixture'
import { SecretCipher } from '../../../agent'
import { DictationRouter } from './dictation.router'
import {
  DICTATION_TOKEN_MINTER,
  DictationService,
  type DictationTokenMinter,
} from './dictation.service'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

export const MINTED = {
  token: 'vcst_abc',
  url: 'wss://ai-gateway.vercel.sh/v4/ai/transcription-model?ai-model-id=microsoft%2Fmai',
}

export type MintCall = Parameters<DictationTokenMinter>[0]

export const recordingMinter = (calls: MintCall[]): DictationTokenMinter => {
  return async (args) => {
    calls.push(args)
    return MINTED
  }
}

export const testCipherService = (): SecretCipherService =>
  new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY }))

export const seedGatewayKey = async (args: { userId: string; apiKey: string }): Promise<void> => {
  const accountId = `acct-gateway-${args.userId}`
  await db.orm.public.AgentAccount.create({
    id: accountId,
    userId: args.userId,
    provider: 'gateway',
    kind: 'api-key',
    origin: 'login',
    label: 'AI Gateway key',
    status: 'active',
    sealedSecret: new SecretCipher(HEX_KEY).encrypt(
      JSON.stringify({ kind: 'api-key', apiKey: args.apiKey }),
    ),
  })
  await db.orm.public.ActiveAccount.create({
    userId: args.userId,
    provider: 'gateway',
    accountId,
  })
}

export const createDictationApp = (args: {
  users: Record<string, string>
  mint: DictationTokenMinter
}): Promise<INestApplication> =>
  createMiddlewareApp({
    rateLimit: 100_000,
    providers: [
      DictationRouter,
      DictationService,
      SessionMiddleware,
      { provide: DICTATION_TOKEN_MINTER, useValue: args.mint },
      { provide: SecretCipherService, useValue: testCipherService() },
      {
        provide: SESSION_VERIFIER,
        useValue: {
          async verify(req: { headers: { authorization?: string } }) {
            const userId = args.users[(req.headers.authorization ?? '').replace(/^Bearer /, '')]
            if (userId === undefined) return null
            return { userId, sessionId: 's', email: '' }
          },
        },
      },
    ],
  })
