import { useMemo, useRef } from 'react'

import { ESettingId, type TSpeechRate } from '@dltech/atlas-core'
import type { TranscriptEntry } from '@dltech/atlas-client/transcript'
import { speechRateSettingOf } from '@dltech/atlas-client/settings'

import { problemOf } from './app-next-support'
import type { ChatSpeechSettings } from './chat-screen-host-props'
import type { SessionApi } from './session-api'
import { latestFinishedReplyOf } from './speech/latest-reply'
import { definitionOfSetting } from './settings-values'
import { useSpeechPlayer, type SpeechPlayerControl } from './use-speech-player'

export function useReadAloud(args: {
  api: SessionApi | null
  settings: ChatSpeechSettings
  entries: readonly TranscriptEntry[]
}): SpeechPlayerControl {
  const latestReply = useMemo(() => latestFinishedReplyOf(args.entries), [args.entries])
  const latestReplyRef = useRef(latestReply)
  latestReplyRef.current = latestReply
  return useSpeechPlayer({
    api: args.api,
    resolution: args.settings.resolution,
    latestReply: () => latestReplyRef.current,
    onRateChange: (rate: TSpeechRate) => {
      const definition = definitionOfSetting(ESettingId.SpeechRate)
      if (definition === undefined) return
      void args.settings.write({ definition, value: speechRateSettingOf(rate) })
    },
    onProblem: problemOf,
  })
}
