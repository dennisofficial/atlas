import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { ESpeechVoice, SPEECH_NEEDS_GATEWAY_KEY_CODE } from '@dltech/atlas-wire'
import { PreconditionFailedException, ServiceUnavailableException } from '@nestjs/common'
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  AUDIO_BYTES,
  FakeSpeechAudioStore,
  recordingSynthesizer,
  seedGatewayKey,
  testCipherService,
  type SynthesizeCall,
} from './speech.router.fixture'
import { SpeechService, providerVoiceOf, type SpeechSynthesizer } from './speech.service'

const USER = 'user-speech'
const TEXT = 'A short reply.'

const serviceWith = (args: {
  synthesize: SpeechSynthesizer
  store: FakeSpeechAudioStore
}): SpeechService => new SpeechService(testCipherService(), args.synthesize, args.store)

const refusalOf = (error: unknown): unknown =>
  error instanceof PreconditionFailedException ? error.getResponse() : error

describe('SpeechService', () => {
  useTestDatabase()

  beforeEach(async () => {
    await seedUser({ db, id: USER })
  })

  it('refuses a caller with no gateway key and never synthesizes', async () => {
    const calls: SynthesizeCall[] = []
    const service = serviceWith({
      synthesize: recordingSynthesizer(calls),
      store: new FakeSpeechAudioStore(),
    })

    const failure = await service
      .synthesize({ userId: USER, text: TEXT, voice: ESpeechVoice.Harper })
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(PreconditionFailedException)
    expect(refusalOf(failure)).toMatchObject({ code: SPEECH_NEEDS_GATEWAY_KEY_CODE })
    expect(calls).toEqual([])
  })

  it('reports availability from the caller gateway key', async () => {
    const service = serviceWith({
      synthesize: recordingSynthesizer([]),
      store: new FakeSpeechAudioStore(),
    })

    expect(await service.availability({ userId: USER })).toEqual({ available: false })
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    expect(await service.availability({ userId: USER })).toEqual({ available: true })
  })

  it('synthesizes with the caller own key and stores the audio on a miss', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const calls: SynthesizeCall[] = []
    const store = new FakeSpeechAudioStore()
    const service = serviceWith({ synthesize: recordingSynthesizer(calls), store })

    const reply = await service.synthesize({
      userId: USER,
      text: TEXT,
      voice: ESpeechVoice.Harper,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      apiKey: 'user-gateway-key',
      model: 'microsoft/mai-voice-2.1-flash',
      voice: 'en-US-Harper',
      text: TEXT,
    })
    expect(reply.cached).toBe(false)
    const [pathname, stored] = [...store.objects.entries()][0] ?? []
    expect(pathname).toStartWith(`speech/${USER}/`)
    expect(pathname).toEndWith('.mp3')
    expect(stored?.contentType).toBe('audio/mpeg')
    expect(stored?.bytes).toEqual(AUDIO_BYTES)
    expect(reply.url).toContain(pathname ?? '')
  })

  it('serves a hit from storage without synthesizing again', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const calls: SynthesizeCall[] = []
    const store = new FakeSpeechAudioStore()
    const service = serviceWith({ synthesize: recordingSynthesizer(calls), store })

    const first = await service.synthesize({ userId: USER, text: TEXT, voice: ESpeechVoice.Harper })
    const second = await service.synthesize({
      userId: USER,
      text: TEXT,
      voice: ESpeechVoice.Harper,
    })

    expect(calls).toHaveLength(1)
    expect(second).toEqual({ url: first.url, cached: true })
  })

  it('keys the cache on the voice, so another voice is a miss', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const calls: SynthesizeCall[] = []
    const store = new FakeSpeechAudioStore()
    const service = serviceWith({ synthesize: recordingSynthesizer(calls), store })

    await service.synthesize({ userId: USER, text: TEXT, voice: ESpeechVoice.Harper })
    await service.synthesize({ userId: USER, text: TEXT, voice: ESpeechVoice.Sage })

    expect(calls.map((call) => call.voice)).toEqual(['en-US-Harper', 'en-US-Sage'])
  })

  it('maps every voice to a locale-prefixed provider id', () => {
    expect(providerVoiceOf(ESpeechVoice.Harper)).toBe('en-US-Harper')
    expect(providerVoiceOf(ESpeechVoice.Ethan)).toBe('en-US-Ethan')
    expect(providerVoiceOf(ESpeechVoice.Grant)).toBe('en-US-Grant')
    expect(providerVoiceOf(ESpeechVoice.Sage)).toBe('en-US-Sage')
    expect(providerVoiceOf(ESpeechVoice.Emily)).toBe('en-GB-Emily')
    expect(providerVoiceOf(ESpeechVoice.Harry)).toBe('en-GB-Harry')
  })

  it('answers service unavailable when synthesis fails', async () => {
    await seedGatewayKey({ userId: USER, apiKey: 'user-gateway-key' })
    const service = serviceWith({
      synthesize: async () => {
        throw new Error('gateway said no')
      },
      store: new FakeSpeechAudioStore(),
    })

    const failure = await service
      .synthesize({ userId: USER, text: TEXT, voice: ESpeechVoice.Harper })
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ServiceUnavailableException)
    expect((failure as ServiceUnavailableException).message).toContain('gateway said no')
  })
})
