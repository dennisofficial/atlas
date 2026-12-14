'use client'

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'

import { type ISpeechPlayerState, SPEECH_RATES, type TSpeechRate } from '@dltech/atlas-core'
import { SpeechPlayerController } from '@dltech/atlas-client/speech'
import { ESpeechFailure } from '@dltech/atlas-client/speech'
import type { ESpeechVoice } from '@dltech/atlas-core'
import { SPEECH_NEEDS_GATEWAY_KEY_NOTICE } from '@dltech/atlas-wire/web'

import { api, cloudCall } from '@/lib/api-client'

import { createSpeechAudio } from './speech-audio'

const UNAVAILABLE = 'Read aloud could not start.'

export type SpeechPlayerScope = {
  available: boolean
  state: ISpeechPlayerState
  rates: readonly number[]
  notice: string | null
  dismissNotice: () => void
  open: (args: { messageId: string; markdown: string }) => void
  toggle: () => void
  back: () => void
  forward: () => void
  seek: (index: number) => void
  seekFraction: (fraction: number) => void
  setRate: (rate: number) => void
  stepRate: (direction: 1 | -1) => void
  close: () => void
}

export function useSpeechController(args: {
  rate: TSpeechRate
  voice: ESpeechVoice
  onRateChange: (rate: TSpeechRate) => void
  onFailure: (message: string) => void
}): SpeechPlayerController {
  const latest = useRef(args)
  latest.current = args
  const controller = useRef<SpeechPlayerController | null>(null)
  if (controller.current === null) {
    controller.current = new SpeechPlayerController({
      rate: args.rate,
      voice: args.voice,
      synthesize: async ({ text, voice }) => {
        const reply = await cloudCall(api.speech.synthesize.mutate({ text, voice }))
        return { url: reply.url }
      },
      createAudio: createSpeechAudio,
      onRateChange: ({ rate }) => latest.current.onRateChange(rate),
      onFailure: ({ failure }) =>
        latest.current.onFailure(
          failure === ESpeechFailure.NeedsGatewayKey
            ? SPEECH_NEEDS_GATEWAY_KEY_NOTICE
            : UNAVAILABLE,
        ),
    })
  }
  const current = controller.current
  useEffect(() => () => current.dispose(), [current])
  useEffect(() => {
    if (current.getState().rate !== args.rate) current.setRate({ rate: args.rate })
  }, [current, args.rate])
  useEffect(() => {
    current.setVoice({ voice: args.voice })
  }, [current, args.voice])
  return current
}

export function useSpeechState(controller: SpeechPlayerController): ISpeechPlayerState {
  return useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
    () => controller.getState(),
  )
}

const rateAt = (rate: number): TSpeechRate | null =>
  SPEECH_RATES.find((option) => option === rate) ?? null

export function useSpeechScope(args: {
  controller: SpeechPlayerController
  available: boolean
  notice: string | null
  dismissNotice: () => void
}): SpeechPlayerScope {
  const { controller, available, notice, dismissNotice } = args
  const state = useSpeechState(controller)
  const setRate = useCallback(
    (rate: number) => {
      const next = rateAt(rate)
      if (next !== null) controller.setRate({ rate: next })
    },
    [controller],
  )
  return useMemo(
    () => ({
      available,
      state,
      rates: SPEECH_RATES,
      notice,
      dismissNotice,
      open: (input: { messageId: string; markdown: string }) => controller.open(input),
      toggle: () => controller.toggle(),
      back: () => controller.back(),
      forward: () => controller.forward(),
      seek: (index: number) => controller.seek({ index }),
      seekFraction: (fraction: number) => controller.seekFraction({ fraction }),
      setRate,
      stepRate: (direction: 1 | -1) => controller.stepRate({ direction }),
      close: () => controller.close(),
    }),
    [available, state, notice, dismissNotice, controller, setRate],
  )
}
