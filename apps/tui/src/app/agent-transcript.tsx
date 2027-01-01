import { ESessionConnection } from '@dltech/atlas-client/stream'
import { shellCardsOf, spawnDockOf, spawnItemsOf } from '@dltech/atlas-client/transcript'
import { transcriptEventsOf } from '@dltech/atlas-client/stream'
import React from 'react'

import { CommandOutputProvider } from '../ui/components/blocks/command-output'
import { NoticeStack } from '../ui/components/notice-stack'
import { Spans } from '../ui/components/spans'
import { Transcript } from '../ui/components/transcript'
import { theme } from '../ui/theme'
import { AgentFooter } from './agent-footer'
import type { SessionClient } from './session-client'
import { eventTypes } from './registered-plugins'
import type { AgentModelReading } from './use-agent-model'
import { useSessionTranscript } from './use-session-transcript'

export function AgentTranscriptScreen(props: {
  client: SessionClient
  sessionId: string
  agentId: string
  name: string
  model: AgentModelReading | null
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
    () =>
      spawnItemsOf({
        events: transcript.events,
        lifecycle: transcriptEventsOf(transcript.foldable, eventTypes),
        inbox: { pending: transcript.pending, events: transcript.rawEvents },
      }),
    [transcript.events, transcript.foldable, transcript.pending, transcript.rawEvents],
  )
  const dock = React.useMemo(() => spawnDockOf({ items: spawns }), [spawns])

  const shells = React.useMemo(
    () =>
      shellCardsOf({
        events: transcript.rawEvents.filter((event) => event.depth === 0),
        pending: transcript.pending,
      }),
    [transcript.rawEvents, transcript.pending],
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
      <CommandOutputProvider
        sessionId={props.sessionId}
        subscribe={props.client.subscribeCommandOutput}
      >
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
          shells={shells}
          {...(props.onOpenAgent === undefined ? {} : { onOpenAgent: props.onOpenAgent })}
        />
      </CommandOutputProvider>
      <NoticeStack width={props.width} />
      <AgentFooter view={transcript.view} model={props.model} width={props.width} />
    </box>
  )
}
