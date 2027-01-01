import React, { useContext, useEffect, useMemo, useState } from 'react'

import { watchCommandOutput, type CommandOutputSubscribe } from '@dltech/atlas-client/session'
import { terminalTextOf } from '@dltech/atlas-client/transcript'
import type { CommandOutputInput } from '@dltech/atlas-protocol'

export type CommandOutputPort = {
  sessionId: string
  watch(args: { call: CommandOutputInput; onText(text: string): void }): () => void
}

const CommandOutputContext = React.createContext<CommandOutputPort | null>(null)

export function CommandOutputProvider(props: {
  sessionId: string
  subscribe: CommandOutputSubscribe
  children: React.ReactNode
}): React.ReactNode {
  const { sessionId, subscribe } = props
  const port = useMemo(
    (): CommandOutputPort => ({
      sessionId,
      watch: ({ call, onText }) => watchCommandOutput({ call, subscribe, onText }),
    }),
    [sessionId, subscribe],
  )

  return (
    <CommandOutputContext.Provider value={port}>{props.children}</CommandOutputContext.Provider>
  )
}

export const useCommandTail = (args: {
  callId: string
  running: boolean
  rows: number
}): string | undefined => {
  const { callId, running, rows } = args
  const port = useContext(CommandOutputContext)
  const [held, setHeld] = useState<{ callId: string; tail: string } | null>(null)

  useEffect(() => {
    if (!running || port === null) return
    let shown = ''
    return port.watch({
      call: { sessionId: port.sessionId, callId },
      onText: (raw) => {
        const tail = terminalTextOf(raw).split('\n').slice(-rows).join('\n')
        if (tail === shown) return
        shown = tail
        setHeld({ callId, tail })
      },
    })
  }, [port, callId, running, rows])

  if (!running || held?.callId !== callId || held.tail === '') return undefined
  return held.tail
}
