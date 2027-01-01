import type { ApiClient } from '@dltech/atlas-api-router'
import { watchCommandOutput } from '@dltech/atlas-client/session'
import { terminalTextOf } from '@dltech/atlas-client/transcript'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

type TCommandOutput = { callId: string; text: string }

const NOTHING: TCommandOutput = { callId: '', text: '' }

export const useCommandOutput = ({
  api,
  sessionId,
  callId,
  enabled,
}: {
  api: ApiClient | undefined
  sessionId: string | undefined
  callId: string
  enabled: boolean
}): string => {
  const [output, setOutput] = useState<TCommandOutput>(NOTHING)
  useFocusEffect(
    useCallback(() => {
      if (!enabled || api === undefined || sessionId === undefined) return undefined
      return watchCommandOutput({
        call: { sessionId, callId },
        subscribe: (input, handlers) => api.commandOutput.watch.subscribe(input, handlers),
        onText: (raw) => setOutput({ callId, text: terminalTextOf(raw) }),
      })
    }, [api, callId, enabled, sessionId]),
  )
  return output.callId === callId ? output.text : ''
}
