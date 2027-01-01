import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'

import { requestAgentSay, requestAgentStop } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import type { SessionPostInput } from '@dltech/atlas-protocol'

import { messageOf } from '@/features/threads/data/message-of'
import type { TranscriptRow } from '@/features/threads/data/transcript-items'
import type { SpawnFeed } from '@/features/threads/data/transcript-spawn-feed'

import type { QueuedTranscript, QueuedTurn } from '../data/queued-transcript'
import { sessionsApi } from '../data/sessions-api'
import { useQueuedTranscript } from '../data/use-queued-transcript'
import { useSessionComposer } from '../data/use-session-composer'
import { useStagedMessages } from '../data/use-staged-messages'

export type AgentSteering = {
  draft: string
  working: boolean
  onDraftChange: (draft: string) => void
  onSend: (text: string) => void
  onStop: () => void
}

const onlyUnsentEditable = (row: QueuedTurn): QueuedTurn =>
  row.withdraw === undefined || row.retryClientId !== undefined
    ? row
    : { ...row, withdraw: { ...row.withdraw, disabled: true } }

const ignoreSent = (): void => undefined
const ignoreAttachments = (): void => undefined

export function useAgentSteering(args: {
  sessionId: string
  agentId: string
  working: boolean
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'pending'>
  items: readonly TranscriptRow[]
  spawns: SpawnFeed
}): {
  steering: AgentSteering
  transcript: readonly TranscriptRow[]
  queued: QueuedTranscript
  lastSentClientId: string | null
} {
  const { sessionId, agentId, working, snapshot } = args
  const api = useMemo(
    () => ({
      post: (input: SessionPostInput) =>
        requestAgentSay({
          api: sessionsApi,
          sessionId,
          agentId,
          text: input.text,
          clientId: input.clientId,
        }),
    }),
    [sessionId, agentId],
  )
  const composer = useSessionComposer({ sessionId: agentId, working, api })
  const { staged, stage } = useStagedMessages({
    sessionId: agentId,
    events: snapshot.events,
    pending: snapshot.pending,
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: ignoreAttachments,
  })
  const shown = useQueuedTranscript({
    sessionId: agentId,
    pending: snapshot.pending,
    events: snapshot.events,
    foldable: snapshot.foldable,
    staged,
    items: args.items,
    spawns: args.spawns,
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: ignoreAttachments,
  })
  const handleStop = useCallback(() => {
    requestAgentStop({ api: sessionsApi, sessionId, agentId }).catch((failure: unknown) => {
      toast.error(messageOf(failure))
    })
  }, [sessionId, agentId])

  return {
    steering: {
      draft: composer.draft,
      working,
      onDraftChange: composer.setDraft,
      onSend: (text) => void composer.handleSubmit({ text, stage, onSent: ignoreSent }),
      onStop: handleStop,
    },
    transcript: shown.transcript,
    queued: {
      ...shown.queued,
      rows: shown.queued.rows.map(onlyUnsentEditable),
      onRetry: (clientId) => void composer.handleRetry(clientId),
    },
    lastSentClientId: composer.lastSentClientId,
  }
}
