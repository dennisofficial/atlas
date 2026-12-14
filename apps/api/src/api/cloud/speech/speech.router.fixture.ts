import type { INestApplication } from '@nestjs/common'
import { db } from '@dltech/atlas-db'

import { EnvService } from '../../../_core/config/env/env.service'
import { SESSION_VERIFIER } from '../../../_core/ports/session-verifier'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { SessionMiddleware } from '../../../_module/session/session.middleware'
import { createMiddlewareApp } from '../../../_module/trpc/trpc-middleware.fixture'
import { SecretCipher } from '../../../agent'
import { SpeechAudioStore } from './speech-audio-store'
import { SpeechRouter } from './speech.router'
import { SPEECH_SYNTHESIZER, SpeechService, type SpeechSynthesizer } from './speech.service'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

export const AUDIO_BYTES = new Uint8Array([0x49, 0x44, 0x33, 0x04])

export type SynthesizeCall = Parameters<SpeechSynthesizer>[0]

export const recordingSynthesizer = (calls: SynthesizeCall[]): SpeechSynthesizer => {
  return async (args) => {
    calls.push(args)
    return AUDIO_BYTES
  }
}

export class FakeSpeechAudioStore extends SpeechAudioStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>()
  readonly put = async (args: {
    pathname: string
    bytes: Uint8Array
    contentType: string
  }): Promise<void> => {
    this.objects.set(args.pathname, { bytes: args.bytes, contentType: args.contentType })
  }
  readonly head = async (args: { pathname: string }): Promise<{ size: number } | null> => {
    const found = this.objects.get(args.pathname)
    return found === undefined ? null : { size: found.bytes.byteLength }
  }
  readonly presignDownload = async (args: {
    pathname: string
  }): Promise<{ downloadUrl: string }> => ({
    downloadUrl: `https://blob.test/get/${args.pathname}?sig=1`,
  })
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

export const createSpeechApp = (args: {
  users: Record<string, string>
  synthesize: SpeechSynthesizer
}): Promise<INestApplication> =>
  createMiddlewareApp({
    rateLimit: 100_000,
    providers: [
      SpeechRouter,
      SpeechService,
      SessionMiddleware,
      { provide: SPEECH_SYNTHESIZER, useValue: args.synthesize },
      { provide: SpeechAudioStore, useClass: FakeSpeechAudioStore },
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
