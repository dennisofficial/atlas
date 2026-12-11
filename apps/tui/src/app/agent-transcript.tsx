import { ESessionConnection } from '@dltech/atlas-client/stream'
import { spawnDockOf, spawnItemsOf } from '@dltech/atlas-client/transcript'
import React from 'react'

import { NoticeStack } from '../ui/components/notice-stack'
import { Spans } from '../ui/components/spans'
import { Transcript } from '../ui/components/transcript'
import { theme } from '../ui/theme'
import type { SessionClient } from './session-client'
import { useSessionTranscript } from './use-session-transcript'

export function AgentTranscriptScreen(props: {
  client: SessionClient
  sessionId: string
  agentId: string
  name: string
  width: number
  cwd: string
  now: () => number
  backLabel: string | null
  message: string | null
  onBack: () => void
  onOpenAgent?: ((agentId: string) => void) | undefined
}): React.ReactNode {
  const transcript = useSessionTranscript({
    client: props.client,
    sessionId: props.sessionId,
    threadId: props.agentId,
    title: props.name,
    now: props.now,
  })
  const spawns = React.useMemo(
    () => spawnItemsOf({ events: transcript.events }),
    [transcript.events],
  )
  const dock = React.useMemo(
    () => spawnDockOf({ items: spawns, events: transcript.rawEvents }),
    [spawns, transcript.rawEvents],
  )

  return (
    <box flexDirection="column" flexGrow={1} width={props.width}>
      <box flexShrink={0} paddingLeft={2} paddingRight={2}>
        <text>
          <Spans
            spans={[
              { text: transcript.name ?? props.agentId, fg: theme.body },
              { text: '   m message', fg: theme.hint },
              ...(props.backLabel === null
                ? []
                : [{ text: `   esc ${props.backLabel}`, fg: theme.hint }]),
            ]}
          />
        </text>
      </box>
      {props.message === null ? null : (
        <box flexShrink={0} paddingLeft={2} paddingRight={2}>
          <text fg={theme.hover}>{`message: ${props.message}`}</text>
        </box>
      )}
      <Transcript
        model={transcript.model}
        width={props.width}
        now={props.now()}
        cwd={props.cwd}
        turn={transcript.turn}
        onNearTop={() => void transcript.loadOlder()}
        cloudConnected={transcript.connection === ESessionConnection.Live}
        spawns={spawns}
        events={transcript.rawEvents}
        docked={dock.docked}
        landedIds={dock.landedIds}
        {...(props.onOpenAgent === undefined ? {} : { onOpenAgent: props.onOpenAgent })}
      />
      <NoticeStack width={props.width} />
    </box>
  )
}
