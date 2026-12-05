import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import {
  DICTATION_MODEL,
  DICTATION_NEEDS_GATEWAY_KEY_CODE,
  dictationTokenReplySchema,
} from '@dltech/atlas-wire'
import { PreconditionFailedException, ServiceUnavailableException } from '@nestjs/common'
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  MINTED,
  recordingMinter,
  seedGatewayKey,
  testCipherService,
  type MintCall,
} from './dictation.router.fixture'
import {
  DictationService,
  dictationUnavailableMessageOf,
  type DictationTokenMinter,
} from './dictation.service'

const USER = 'user-dictation'

const serviceWith = (mint: DictationTokenMinter): DictationService =>
  new DictationService(testCipherService(), mint)

const refusalOf = (error: unknown): unknown =>
  error instanceof PreconditionFailedException ? error.getResponse() : error

describe('DictationService', () => {
  useTestDatabase()

  beforeEach(async () => {
    await seedUser({ db, id: USER })
  })

  it('mints the token with the caller own gateway key', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const calls: MintCall[] = []

    const reply = dictationTokenReplySchema.parse(
      await serviceWith(recordingMinter(calls)).token({ userId: USER }),
    )

    expect(calls).toEqual([{ apiKey: 'user-gateway-key', model: DICTATION_MODEL }])
    expect(reply).toEqual({ ...MINTED, model: DICTATION_MODEL })
  })

  it('refuses a caller with no gateway key and never mints', async () => {
    const calls: MintCall[] = []

    const failure = await serviceWith(recordingMinter(calls))
      .token({ userId: USER })
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(PreconditionFailedException)
    expect(refusalOf(failure)).toMatchObject({ code: DICTATION_NEEDS_GATEWAY_KEY_CODE })
    expect(calls).toEqual([])
  })

  it('reports availability from the caller gateway key', async () => {
    const service = serviceWith(recordingMinter([]))

    expect(await service.availability({ userId: USER })).toEqual({ available: false })
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    expect(await service.availability({ userId: USER })).toEqual({ available: true })
  })

  it('answers service unavailable when minting fails', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const service = serviceWith(async () => {
      throw new Error('gateway said no')
    })

    const failure = service.token({ userId: USER }).catch((error: unknown) => error)

    expect(await failure).toBeInstanceOf(ServiceUnavailableException)
    expect(dictationUnavailableMessageOf(new Error('gateway said no'))).toBe(
      'Dictation is unavailable: gateway said no',
    )
    expect(dictationUnavailableMessageOf(undefined)).toBe('Dictation is unavailable.')
  })
})
