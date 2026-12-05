import { db } from '@dltech/atlas-db'
import {
  DICTATION_MODEL,
  DICTATION_NEEDS_GATEWAY_KEY_CODE,
  DICTATION_NEEDS_GATEWAY_KEY_NOTICE,
  type DictationAvailabilityReply,
  type DictationTokenReply,
} from '@dltech/atlas-wire'
import {
  Inject,
  Injectable,
  PreconditionFailedException,
  ServiceUnavailableException,
} from '@nestjs/common'

import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { gatewayKeyOf } from '../../../agent'

export const DICTATION_TOKEN_MINTER = Symbol('DICTATION_TOKEN_MINTER')

export interface IMintedDictationToken {
  token: string
  url: string
}

export type DictationTokenMinter = (args: {
  apiKey: string
  model: string
}) => Promise<IMintedDictationToken>

export const dictationUnavailableMessageOf = (error: unknown): string =>
  error instanceof Error && error.message !== ''
    ? `Dictation is unavailable: ${error.message}`
    : 'Dictation is unavailable.'

const needsGatewayKey = (): PreconditionFailedException =>
  new PreconditionFailedException({
    message: DICTATION_NEEDS_GATEWAY_KEY_NOTICE,
    code: DICTATION_NEEDS_GATEWAY_KEY_CODE,
  })

const ACCOUNT_ROWS = {
  accounts: async (userId: string) => await db.orm.public.AgentAccount.where({ userId }).all(),
  active: async (userId: string) => await db.orm.public.ActiveAccount.where({ userId }).all(),
}

@Injectable()
export class DictationService {
  constructor(
    @Inject(SecretCipherService) private readonly cipher: SecretCipherService,
    @Inject(DICTATION_TOKEN_MINTER) private readonly mint: DictationTokenMinter,
  ) {}

  async availability(args: { userId: string }): Promise<DictationAvailabilityReply> {
    return { available: (await this.gatewayKey(args)) !== undefined }
  }

  async token(args: { userId: string }): Promise<DictationTokenReply> {
    const apiKey = await this.gatewayKey(args)
    if (apiKey === undefined) throw needsGatewayKey()
    try {
      const { token, url } = await this.mint({ apiKey, model: DICTATION_MODEL })
      return { token, url, model: DICTATION_MODEL }
    } catch (error) {
      throw new ServiceUnavailableException(dictationUnavailableMessageOf(error))
    }
  }

  private gatewayKey(args: { userId: string }): Promise<string | undefined> {
    return gatewayKeyOf({ rows: ACCOUNT_ROWS, cipher: this.cipher, userId: args.userId })
  }
}
