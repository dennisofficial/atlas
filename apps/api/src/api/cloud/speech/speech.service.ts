import { createHash } from 'node:crypto'

import { ESpeechVoice } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import {
  SPEECH_MODEL,
  SPEECH_NEEDS_GATEWAY_KEY_CODE,
  SPEECH_NEEDS_GATEWAY_KEY_NOTICE,
  type SpeechAvailabilityReply,
  type SpeechSynthesizeReply,
} from '@dltech/atlas-wire'
import {
  Inject,
  Injectable,
  PreconditionFailedException,
  ServiceUnavailableException,
} from '@nestjs/common'

import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { gatewayKeyOf } from '../../../agent'
import { SpeechAudioStore } from './speech-audio-store'

export const SPEECH_SYNTHESIZER = Symbol('SPEECH_SYNTHESIZER')

export type SpeechSynthesizer = (args: {
  apiKey: string
  model: string
  voice: string
  text: string
}) => Promise<Uint8Array>

const PROVIDER_VOICES: Record<ESpeechVoice, string> = {
  [ESpeechVoice.Harper]: 'en-US-Harper',
  [ESpeechVoice.Ethan]: 'en-US-Ethan',
  [ESpeechVoice.Grant]: 'en-US-Grant',
  [ESpeechVoice.Sage]: 'en-US-Sage',
  [ESpeechVoice.Emily]: 'en-GB-Emily',
  [ESpeechVoice.Harry]: 'en-GB-Harry',
}

export const providerVoiceOf = (voice: ESpeechVoice): string => PROVIDER_VOICES[voice]

export const speechUnavailableMessageOf = (error: unknown): string =>
  error instanceof Error && error.message !== ''
    ? `Read aloud is unavailable: ${error.message}`
    : 'Read aloud is unavailable.'

const needsGatewayKey = (): PreconditionFailedException =>
  new PreconditionFailedException({
    message: SPEECH_NEEDS_GATEWAY_KEY_NOTICE,
    code: SPEECH_NEEDS_GATEWAY_KEY_CODE,
  })

const pathnameOf = (args: { userId: string; providerVoice: string; text: string }): string => {
  const digest = createHash('sha256')
    .update([SPEECH_MODEL, args.providerVoice, args.text].join('|'))
    .digest('hex')
  return `speech/${args.userId}/${digest}.mp3`
}

const ACCOUNT_ROWS = {
  accounts: async (userId: string) => await db.orm.public.AgentAccount.where({ userId }).all(),
  active: async (userId: string) => await db.orm.public.ActiveAccount.where({ userId }).all(),
}

@Injectable()
export class SpeechService {
  constructor(
    @Inject(SecretCipherService) private readonly cipher: SecretCipherService,
    @Inject(SPEECH_SYNTHESIZER) private readonly synthesizeWith: SpeechSynthesizer,
    @Inject(SpeechAudioStore) private readonly store: SpeechAudioStore,
  ) {}

  async availability(args: { userId: string }): Promise<SpeechAvailabilityReply> {
    return { available: (await this.gatewayKey(args)) !== undefined }
  }

  async synthesize(args: {
    userId: string
    text: string
    voice: ESpeechVoice
  }): Promise<SpeechSynthesizeReply> {
    const apiKey = await this.gatewayKey(args)
    if (apiKey === undefined) throw needsGatewayKey()
    const providerVoice = providerVoiceOf(args.voice)
    const pathname = pathnameOf({ userId: args.userId, providerVoice, text: args.text })

    const found = await this.store.head({ pathname })
    if (found !== null) {
      const { downloadUrl } = await this.store.presignDownload({ pathname })
      return { url: downloadUrl, cached: true }
    }

    let bytes: Uint8Array
    try {
      bytes = await this.synthesizeWith({
        apiKey,
        model: SPEECH_MODEL,
        voice: providerVoice,
        text: args.text,
      })
    } catch (error) {
      throw new ServiceUnavailableException(speechUnavailableMessageOf(error))
    }

    try {
      await this.store.put({ pathname, bytes, contentType: 'audio/mpeg' })
    } catch (error) {
      throw new ServiceUnavailableException(speechUnavailableMessageOf(error))
    }
    const { downloadUrl } = await this.store.presignDownload({ pathname })
    return { url: downloadUrl, cached: false }
  }

  private gatewayKey(args: { userId: string }): Promise<string | undefined> {
    return gatewayKeyOf({ rows: ACCOUNT_ROWS, cipher: this.cipher, userId: args.userId })
  }
}
