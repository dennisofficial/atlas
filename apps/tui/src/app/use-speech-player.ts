import type { KeyEvent } from '@opentui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  initialSpeechPlayerState,
  type ISpeechPlayerState,
  type SettingsResolution,
  type TSpeechRate,
} from '@dltech/atlas-core'
import { ESpeechFailure, SpeechPlayerController } from '@dltech/atlas-client/speech'
import { speechRateOf, speechSettingsFrom } from '@dltech/atlas-client/settings'

import type { SessionApi } from './session-api'
import type { ReadableReply } from './speech/latest-reply'
import { binariesOnPath, processSpeechAudio } from './speech/process-audio'
import { playerKindOf, SPEECH_PLAYER_MISSING } from './speech/player-command'

export type SpeechPlayerControl = {
  state: ISpeechPlayerState
  isOpen: () => boolean
  openReply: () => void
  toggle: () => void
  handleKey: (key: KeyEvent) => boolean
}

export const SPEECH_NEEDS_KEY_NOTICE =
  'Read aloud needs your AI Gateway key — add it in settings (ctrl+a)'

const NOTHING_TO_READ = 'there is no finished reply to read aloud yet'

const speechValuesOf = (
  resolution: SettingsResolution,
): ReadonlyMap<string, string | number | boolean> =>
  new Map([...resolution.settings].map(([id, held]) => [id, held.value] as const))

const matched = (args: { key: KeyEvent; name: string; ctrl?: boolean; shift?: boolean }): boolean =>
  args.key.name === args.name &&
  args.key.ctrl === (args.ctrl ?? false) &&
  args.key.shift === (args.shift ?? false)

export function useSpeechPlayer(args: {
  api: SessionApi | null
  resolution: SettingsResolution
  latestReply: () => ReadableReply | null
  onRateChange: (rate: TSpeechRate) => void
  onProblem: (reason: string) => void
}): SpeechPlayerControl {
  const speech = speechSettingsFrom(speechValuesOf(args.resolution))
  const voice = useRef(speech.voice)
  voice.current = speech.voice
  const rate = useRef(speechRateOf(speech.rate))
  rate.current = speechRateOf(speech.rate)
  const fail = useRef(args.onProblem)
  fail.current = args.onProblem
  const rateChanged = useRef(args.onRateChange)
  rateChanged.current = args.onRateChange
  const binaries = useMemo(() => binariesOnPath(), [])

  const controller = useMemo(() => {
    if (args.api === null) return null
    const api = args.api
    return new SpeechPlayerController({
      synthesize: ({ text, voice: spokenIn }) => api.synthesizeSpeech({ text, voice: spokenIn }),
      createAudio: (events) => processSpeechAudio(events, binaries),
      rate: rate.current,
      voice: voice.current,
      onRateChange: ({ rate: next }) => rateChanged.current(next),
      onFailure: ({ failure, message }) => {
        if (failure === ESpeechFailure.NeedsGatewayKey) {
          fail.current(SPEECH_NEEDS_KEY_NOTICE)
          return
        }
        fail.current(message)
      },
    })
  }, [args.api, binaries])

  const [state, setState] = useState<ISpeechPlayerState>(
    () => controller?.getState() ?? initialSpeechPlayerState({ rate: rate.current }),
  )

  useEffect(() => {
    if (controller === null) return undefined
    setState(controller.getState())
    const unsubscribe = controller.subscribe(() => setState(controller.getState()))
    return () => {
      unsubscribe()
      controller.dispose()
    }
  }, [controller])

  const isOpen = useCallback((): boolean => state.messageId !== null, [state.messageId])

  const openReply = useCallback(() => {
    if (controller === null) {
      fail.current('read aloud is not connected')
      return
    }
    if (playerKindOf(binaries) === null) {
      fail.current(SPEECH_PLAYER_MISSING)
      return
    }
    const reply = args.latestReply()
    if (reply === null) {
      fail.current(NOTHING_TO_READ)
      return
    }
    controller.open({ messageId: reply.messageId, markdown: reply.markdown })
  }, [args.latestReply, binaries, controller])

  const toggle = useCallback(() => {
    if (controller === null) return
    if (state.messageId === null) {
      openReply()
      return
    }
    controller.toggle()
  }, [controller, openReply, state.messageId])

  const handleKey = useCallback(
    (key: KeyEvent): boolean => {
      if (controller === null) return false
      if (state.messageId === null) {
        if (!matched({ key, name: 's', ctrl: true })) return false
        openReply()
        return true
      }
      if (matched({ key, name: 's', ctrl: true })) {
        controller.toggle()
        return true
      }
      if (matched({ key, name: 'x', ctrl: true })) {
        controller.close()
        return true
      }
      if (matched({ key, name: 'left', ctrl: true })) {
        controller.back()
        return true
      }
      if (matched({ key, name: 'right', ctrl: true })) {
        controller.forward()
        return true
      }
      if (matched({ key, name: 'left', ctrl: true, shift: true })) {
        controller.stepRate({ direction: -1 })
        return true
      }
      if (matched({ key, name: 'right', ctrl: true, shift: true })) {
        controller.stepRate({ direction: 1 })
        return true
      }
      return false
    },
    [controller, openReply, state.messageId],
  )

  return useMemo(
    () => ({ state, isOpen, openReply, toggle, handleKey }),
    [handleKey, isOpen, openReply, state, toggle],
  )
}
