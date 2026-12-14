import { describe, expect, it } from 'bun:test'

import { ESpeechVoice, type TSpeechRate } from '@dltech/atlas-core'
import { SPEECH_NEEDS_GATEWAY_KEY_CODE } from '@dltech/atlas-wire/web'

import type { ISpeechAudioEvents, SpeechSynthesize } from '../audio'
import { SpeechPlayerController } from '../controller'
import { ESpeechFailure, isNeedsGatewayKeyError } from '../failure'

const MARKDOWN = 'Alpha one. Bravo two. Charlie three. Delta four. Echo five.'

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

interface IDeferred {
  text: string
  voice: ESpeechVoice
  resolve: (value: { url: string }) => void
  reject: (error: unknown) => void
}

const harness = (args: { rate?: TSpeechRate; concurrency?: number; ahead?: number } = {}) => {
  const deferreds: IDeferred[] = []
  const synthesize: SpeechSynthesize = ({ text, voice }) =>
    new Promise((resolve, reject) => {
      deferreds.push({ text, voice, resolve, reject })
    })
  const plays: Array<{ url: string; rate: number; fromMs: number }> = []
  const rates: number[] = []
  const counts = { pause: 0, stop: 0, dispose: 0 }
  let events: ISpeechAudioEvents
  const failures: Array<{ failure: ESpeechFailure; message: string }> = []
  const rateChanges: TSpeechRate[] = []
  const controller = new SpeechPlayerController({
    synthesize,
    createAudio: (audioEvents) => {
      events = audioEvents
      return {
        play: (playArgs) => plays.push(playArgs),
        pause: () => {
          counts.pause += 1
        },
        setRate: ({ rate }) => rates.push(rate),
        stop: () => {
          counts.stop += 1
        },
        dispose: () => {
          counts.dispose += 1
        },
      }
    },
    rate: args.rate ?? 1.5,
    voice: ESpeechVoice.Harper,
    concurrency: args.concurrency,
    prefetchAhead: args.ahead,
    onFailure: ({ failure, message }) => failures.push({ failure, message }),
    onRateChange: ({ rate }) => rateChanges.push(rate),
  })
  const audio = (): ISpeechAudioEvents => events
  return { controller, deferreds, plays, rates, counts, failures, rateChanges, audio }
}

describe('SpeechPlayerController', () => {
  it('fetches the first clips up to the concurrency cap', async () => {
    const { controller, deferreds } = harness({ concurrency: 2 })
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    expect(deferreds.length).toBe(2)
    expect(controller.getState().playing).toBe(true)
  })

  it('plays the first clip once its url is ready', async () => {
    const { controller, deferreds, plays } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.resolve({ url: 'u0' })
    await flush()
    expect(plays.at(-1)).toEqual({ url: 'u0', rate: 1.5, fromMs: 0 })
  })

  it('advances to the next clip when ended', async () => {
    const { controller, deferreds, plays, audio } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.resolve({ url: 'u0' })
    deferreds[1]?.resolve({ url: 'u1' })
    await flush()
    audio().onEnded()
    await flush()
    expect(controller.getState().index).toBe(1)
    expect(plays.at(-1)).toEqual({ url: 'u1', rate: 1.5, fromMs: 0 })
  })

  it('plays a sought clip from the start once it loads', async () => {
    const { controller, deferreds, plays } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.resolve({ url: 'u0' })
    deferreds[1]?.resolve({ url: 'u1' })
    await flush()
    controller.seek({ index: 2 })
    await flush()
    const sought = deferreds.find((entry) => entry.text.startsWith('Charlie'))
    sought?.resolve({ url: 'u2' })
    await flush()
    expect(controller.getState().index).toBe(2)
    expect(plays.at(-1)).toEqual({ url: 'u2', rate: 1.5, fromMs: 0 })
  })

  it('stops the playing audio before the sought clip is ready', async () => {
    const { controller, deferreds, plays, counts } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.resolve({ url: 'u0' })
    deferreds[1]?.resolve({ url: 'u1' })
    await flush()
    expect(plays.at(-1)?.url).toBe('u0')
    controller.seek({ index: 2 })
    expect(counts.pause + counts.stop).toBeGreaterThan(0)
    await flush()
    deferreds.find((entry) => entry.text.startsWith('Charlie'))?.resolve({ url: 'u2' })
    await flush()
    expect(plays.at(-1)).toEqual({ url: 'u2', rate: 1.5, fromMs: 0 })
  })

  it('replays the current sentence from the start when back is pressed past the threshold', async () => {
    const { controller, deferreds, plays, audio } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    controller.seek({ index: 1 })
    await flush()
    deferreds.find((entry) => entry.text.startsWith('Bravo'))?.resolve({ url: 'u1' })
    await flush()
    expect(plays.at(-1)).toEqual({ url: 'u1', rate: 1.5, fromMs: 0 })
    audio().onProgress({ elapsedMs: 2000 })
    const before = plays.length
    controller.back()
    await flush()
    expect(controller.getState().index).toBe(1)
    expect(plays.length).toBe(before + 1)
    expect(plays.at(-1)).toEqual({ url: 'u1', rate: 1.5, fromMs: 0 })
  })

  it('restarts the sentence when back is pressed past the threshold', async () => {
    const { controller, deferreds, audio } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    controller.seek({ index: 1 })
    await flush()
    deferreds.find((entry) => entry.text.startsWith('Bravo'))?.resolve({ url: 'u1' })
    await flush()
    audio().onProgress({ elapsedMs: 2000 })
    controller.back()
    expect(controller.getState().index).toBe(1)
    audio().onProgress({ elapsedMs: 500 })
    controller.back()
    expect(controller.getState().index).toBe(0)
  })

  it('applies a rate change to the audio and reports it', () => {
    const { controller, rates, rateChanges } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    controller.setRate({ rate: 1.75 })
    expect(controller.getState().rate).toBe(1.75)
    expect(rates).toEqual([1.75])
    expect(rateChanges).toEqual([1.75])
  })

  it('refetches with the new voice after a voice change', async () => {
    const { controller, deferreds } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    const before = deferreds.length
    controller.setVoice({ voice: ESpeechVoice.Ethan })
    await flush()
    expect(deferreds.length).toBeGreaterThan(before)
    expect(deferreds.at(-1)?.voice).toBe(ESpeechVoice.Ethan)
  })

  it('closes and reports NeedsGatewayKey on a 412', async () => {
    const { controller, deferreds, failures } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.reject({ data: { details: { code: SPEECH_NEEDS_GATEWAY_KEY_CODE } } })
    await flush()
    expect(failures[0]?.failure).toBe(ESpeechFailure.NeedsGatewayKey)
    expect(controller.getState().messageId).toBeNull()
  })

  it('pauses after three failures in a row', async () => {
    const { controller, deferreds, failures } = harness({ concurrency: 1 })
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    deferreds[0]?.reject(new Error('boom one'))
    await flush()
    deferreds[1]?.reject(new Error('boom two'))
    await flush()
    deferreds[2]?.reject(new Error('boom three'))
    await flush()
    expect(controller.getState().playing).toBe(false)
    expect(failures.at(-1)?.failure).toBe(ESpeechFailure.Unavailable)
  })

  it('ignores a stale result after close', async () => {
    const { controller, deferreds, plays } = harness()
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    await flush()
    controller.close()
    deferreds[0]?.resolve({ url: 'u0' })
    await flush()
    expect(controller.getState().messageId).toBeNull()
    expect(plays.length).toBe(0)
  })

  it('notifies subscribers and keeps getState stable between changes', () => {
    const { controller } = harness()
    const first = controller.getState()
    expect(controller.getState()).toBe(first)
    let calls = 0
    const unsubscribe = controller.subscribe(() => {
      calls += 1
    })
    controller.open({ messageId: 'm1', markdown: MARKDOWN })
    expect(calls).toBeGreaterThan(0)
    expect(controller.getState()).not.toBe(first)
    unsubscribe()
    const count = calls
    controller.setRate({ rate: 2 })
    expect(calls).toBe(count)
  })
})

describe('isNeedsGatewayKeyError', () => {
  it('reads the code from the tRPC error details', () => {
    expect(
      isNeedsGatewayKeyError({
        data: { httpStatus: 412, details: { code: SPEECH_NEEDS_GATEWAY_KEY_CODE } },
      }),
    ).toBe(true)
  })

  it('reads a direct code and a nested cause', () => {
    expect(isNeedsGatewayKeyError({ code: SPEECH_NEEDS_GATEWAY_KEY_CODE })).toBe(true)
    expect(
      isNeedsGatewayKeyError({ cause: { data: { code: SPEECH_NEEDS_GATEWAY_KEY_CODE } } }),
    ).toBe(true)
  })

  it('is false for an unrelated error', () => {
    expect(isNeedsGatewayKeyError(new Error('boom'))).toBe(false)
    expect(isNeedsGatewayKeyError(null)).toBe(false)
  })
})
