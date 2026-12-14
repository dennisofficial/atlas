import {
  createSpeechKeyer,
  type ESpeechVoice,
  type ISpeechPlayerState,
  splitSentences,
  type TSpeechRate,
} from '@dltech/atlas-core'
import { type ISpeechControllerArgs, SpeechPlayerController } from '@dltech/atlas-client/speech'
import {
  speechRateOf,
  speechRateSettingOf,
  SPEECH_SETTING_KEYS,
  speechSettingsFrom,
} from '@dltech/atlas-client/settings'
import type { IMarkdownSpeech } from '@dltech/atlas-ui-native'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { router } from 'expo-router'
import { Alert, AppState } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { useSettings } from '../../settings/settings-provider'
import { speechFailureNoticeOf } from './speech-failure-notice'
import { createExpoSpeechAudio } from './speech-audio'

const NO_SPEECH: ISpeech | undefined = undefined

const openGatewayKey = (): void => router.push('/settings/providers')

export interface ISpeech {
  activeKey: string | null
  activeMessageId: string | null
  available: boolean
  player: SpeechPlayerController
  rate: TSpeechRate
  state: ISpeechPlayerState
  voice: ESpeechVoice
  open: (args: { messageId: string; markdown: string }) => void
  clear: () => void
  markdownFor: (messageId: string) => IMarkdownSpeech | undefined
}

const SpeechContext = createContext<ISpeech | undefined>(NO_SPEECH)

const useSpeechAvailability = (): boolean => {
  const { api } = useAuth()
  const [available, setAvailable] = useState(false)
  const [foregrounds, setForegrounds] = useState(0)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setForegrounds((count) => count + 1)
    })
    return () => subscription.remove()
  }, [])
  useEffect(() => {
    if (api === undefined) return undefined
    let cancelled = false
    void api.speech.availability
      .query({})
      .then((reply) => {
        if (!cancelled) setAvailable(reply.available)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [api, foregrounds])
  return available
}

export const SpeechProvider = ({ children }: { children: ReactNode }) => {
  const { api } = useAuth()
  const settings = useSettings()
  const available = useSpeechAvailability()
  const { voice, rate: rateSetting } = speechSettingsFrom(settings.values)
  const rate = speechRateOf(rateSetting)
  const apiRef = useRef(api)
  apiRef.current = api
  const saveRef = useRef(settings.save)
  saveRef.current = settings.save
  const rateRef = useRef(rate)
  rateRef.current = rate

  const [player] = useState(() => {
    const args: ISpeechControllerArgs = {
      synthesize: (request) => {
        const client = apiRef.current
        if (client === undefined) {
          return Promise.reject(new Error('Sign in to read replies aloud.'))
        }
        return client.speech.synthesize.mutate(request)
      },
      createAudio: createExpoSpeechAudio,
      rate: rateRef.current,
      voice,
      onFailure: ({ failure, message }) => {
        const notice = speechFailureNoticeOf({ failure, message })
        Alert.alert(
          notice.title,
          notice.message,
          notice.actions.map((action) => ({
            text: action.text,
            onPress: action.opensGatewayKey ? openGatewayKey : undefined,
          })),
        )
      },
      onRateChange: ({ rate: next }) => {
        void saveRef.current({ [SPEECH_SETTING_KEYS.rate]: speechRateSettingOf(next) })
      },
    }
    return new SpeechPlayerController(args)
  })

  const state = useSyncExternalStore(
    useCallback((listener) => player.subscribe(listener), [player]),
    () => player.getState(),
  )

  useEffect(() => () => player.dispose(), [player])

  useEffect(() => {
    if (player.getState().rate !== rate) player.setRate({ rate })
  }, [player, rate])

  useEffect(() => {
    player.setVoice({ voice })
  }, [player, voice])

  const open = useCallback(
    (args: { messageId: string; markdown: string }) => player.open(args),
    [player],
  )
  const clear = useCallback(() => player.close(), [player])

  const markdownFor = useCallback(
    (messageId: string): IMarkdownSpeech | undefined => {
      if (state.messageId !== messageId) return undefined
      const segments = state.segments
      return {
        activeKey: segments[state.index]?.key ?? null,
        isDone: (key) => {
          const at = segments.findIndex((segment) => segment.key === key)
          return at !== -1 && at < state.index
        },
        onPressKey: (key) => {
          const at = segments.findIndex((segment) => segment.key === key)
          if (at !== -1) player.seek({ index: at })
        },
        split: splitSentences,
        createKeyer: createSpeechKeyer,
      }
    },
    [player, state],
  )

  const value = useMemo<ISpeech>(
    () => ({
      activeKey: state.messageId === null ? null : (state.segments[state.index]?.key ?? null),
      activeMessageId: state.messageId,
      available,
      player,
      rate: state.rate,
      state,
      voice,
      open,
      clear,
      markdownFor,
    }),
    [state, available, player, voice, open, clear, markdownFor],
  )

  return <SpeechContext.Provider value={value}>{children}</SpeechContext.Provider>
}

export const useSpeech = (): ISpeech | undefined => useContext(SpeechContext)
