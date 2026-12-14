'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { DEFAULT_SPEECH_VOICE, type TSpeechRate } from '@dltech/atlas-core'
import {
  SPEECH_SETTING_KEYS,
  speechRateOf,
  speechRateSettingOf,
  speechSettingsFrom,
} from '@dltech/atlas-client/settings'

import { api, cloudCall } from '@/lib/api-client'
import { useCloudSettings } from '@/lib/cloud-settings'
import { useCloudQuery } from '@/lib/use-cloud-query'
import { EQueryState } from '@/lib/use-cloud-query'

import { type SpeechPlayerScope, useSpeechController, useSpeechScope } from './use-speech-player'
import { useSpeechHotkeys } from './use-speech-hotkeys'

export type { SpeechPlayerScope }

const SpeechPlayerContext = createContext<SpeechPlayerScope | null>(null)

export function SpeechPlayerProvider({ children }: { children: ReactNode }) {
  const settings = useCloudSettings()
  const values = settings.query.data
  const speech = useMemo(() => speechSettingsFrom(values ?? new Map()), [values])
  const rate = speechRateOf(speech.rate)
  const voice = speech.voice
  const [notice, setNotice] = useState<string | null>(null)
  const availability = useCloudQuery({
    key: 'speech:availability',
    load: async () => (await cloudCall(api.speech.availability.query({}))).available,
  })
  const { save } = settings
  const handleRateChange = useCallback(
    (next: TSpeechRate) => {
      if (next === rate) return
      void save({ [SPEECH_SETTING_KEYS.rate]: speechRateSettingOf(next) })
    },
    [rate, save],
  )
  const handleFailure = useCallback((message: string) => setNotice(message), [])
  const controller = useSpeechController({
    rate,
    voice: voice ?? DEFAULT_SPEECH_VOICE,
    onRateChange: handleRateChange,
    onFailure: handleFailure,
  })
  const dismissNotice = useCallback(() => setNotice(null), [])
  const scope = useSpeechScope({
    controller,
    available: availability.state === EQueryState.Ready && availability.data,
    notice,
    dismissNotice,
  })
  useSpeechHotkeys(scope)
  return <SpeechPlayerContext.Provider value={scope}>{children}</SpeechPlayerContext.Provider>
}

export function useSpeechPlayer(): SpeechPlayerScope {
  const scope = useContext(SpeechPlayerContext)
  if (scope === null) throw new Error('useSpeechPlayer needs a SpeechPlayerProvider')
  return scope
}

export function useSpeechPlayerOptional(): SpeechPlayerScope | null {
  return useContext(SpeechPlayerContext)
}
