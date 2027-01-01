'use client'

import { useEffect, useState } from 'react'

import { watchCommandOutput } from '@dltech/atlas-client/session'
import { terminalTextOf } from '@dltech/atlas-client/transcript'

import { api } from '@/lib/api-client'

export function useCommandOutput(args: {
  sessionId: string | null
  callId: string
  enabled: boolean
}): string {
  const { sessionId, callId, enabled } = args
  const [text, setText] = useState('')
  useEffect(() => {
    if (!enabled || sessionId === null) return
    setText('')
    return watchCommandOutput({
      call: { sessionId, callId },
      subscribe: (input, handlers) => api.commandOutput.watch.subscribe(input, handlers),
      onText: (raw) => setText(terminalTextOf(raw)),
    })
  }, [sessionId, callId, enabled])
  return text
}
