import type { ApiClient } from '@dltech/atlas-api-router'
import { requestAgentSay, requestAgentStop } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { cardedInboxIdsOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'
import { randomUUID } from 'expo-crypto'
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'

import type { ThreadRow } from '../rows'
import { type QueuedTranscript, queuedTranscriptOf } from './queued-transcript'
import { stagedRowsOf, type ThreadView } from './rows'
import { clientIdOfSend, postStagedSend } from './staged-send'
import { stagedStore } from './staged-store'
import { type RestoredDraft, useRestoredDraft } from './use-restored-draft'
import { useStagedSettlement } from './use-staged-settlement'

const STOP_FAILURE = 'Could not stop this sub-agent. Try again.'

const NO_OWNED_IDS: ReadonlySet<number> = new Set()

export type AgentComposer = {
  working: boolean
  restored: RestoredDraft | undefined
  onSend: (message: { text: string; attachments: Attachment[] }) => Promise<boolean>
  onStop: (() => void) | undefined
}

export type AgentMessages = {
  composer: AgentComposer | undefined
  stagedRows: readonly ThreadRow[]
  queued: QueuedTranscript
}

const commandApiOf = (api: ApiClient) => ({
  command: (input: Parameters<ApiClient['sessions']['command']['mutate']>[0]) =>
    api.sessions.command.mutate(input),
})

export const useAgentMessages = (args: {
  api: ApiClient | undefined
  sessionId: string
  agentId: string
  parentThreadId: string | undefined
  snapshot: Pick<SessionSnapshot, 'events' | 'pending'>
  view: Pick<ThreadView, 'docked' | 'shells'>
  working: boolean
  now: number
  onNotice: (notice: string | undefined) => void
}): AgentMessages => {
  const { api, sessionId, agentId, parentThreadId, snapshot, view, working, now, onNotice } = args
  const subscribeStaged = useCallback(
    (listener: () => void) => stagedStore.subscribe({ sessionId: agentId, listener }),
    [agentId],
  )
  const getStaged = useCallback(() => stagedStore.stagedOf(agentId), [agentId])
  const staged = useSyncExternalStore(subscribeStaged, getStaged, getStaged)
  const settleStaged = useCallback(
    (clientIds: ReadonlySet<string>) => stagedStore.settle({ sessionId: agentId, clientIds }),
    [agentId],
  )
  const { restored, restore } = useRestoredDraft()
  const unread = useMemo(
    () =>
      new Set(
        snapshot.pending.pending.flatMap((input) =>
          input.message?.clientId === undefined ? [] : [input.message.clientId],
        ),
      ),
    [snapshot.pending],
  )
  useStagedSettlement({
    staged,
    events: snapshot.events,
    unread,
    ownedInboxIds: NO_OWNED_IDS,
    onSettled: settleStaged,
    onRestore: restore,
    onNotice,
  })

  const stagedRows = useMemo(
    () =>
      stagedRowsOf({
        snapshot: { events: snapshot.events, status: undefined },
        staged,
        working,
      }),
    [snapshot.events, staged, working],
  )
  const queued = useMemo(
    () =>
      queuedTranscriptOf({
        snapshot: { pending: snapshot.pending, events: snapshot.events, status: undefined },
        staged,
        working,
        now,
        hiddenInboxIds: cardedInboxIdsOf({ agents: view.docked, shells: view.shells }),
      }),
    [snapshot.pending, snapshot.events, staged, working, now, view.docked, view.shells],
  )

  const retryClientId = useRef<string | undefined>(undefined)
  const handleSend = useCallback(
    async (message: { text: string }): Promise<boolean> => {
      const text = message.text.trim()
      if (api === undefined || text.length === 0) return false
      const clientId = clientIdOfSend({ retry: retryClientId.current, mint: () => randomUUID() })
      retryClientId.current = clientId
      try {
        await postStagedSend({
          sessionId,
          message: { clientId, text, attachments: [] },
          post: (input) =>
            requestAgentSay({
              api: commandApiOf(api),
              sessionId,
              agentId,
              text: input.text,
              clientId,
            }),
          onPosted: (posted) => {
            retryClientId.current = undefined
            onNotice(undefined)
            stagedStore.stage({ sessionId: agentId, message: posted })
          },
        })
      } catch {
        return false
      }
      return true
    },
    [api, sessionId, agentId, onNotice],
  )

  const stopping = useRef(false)
  const handleStop = useCallback(() => {
    if (api === undefined || stopping.current) return
    stopping.current = true
    onNotice(undefined)
    requestAgentStop({ api: commandApiOf(api), sessionId, agentId })
      .catch(() => onNotice(STOP_FAILURE))
      .finally(() => {
        stopping.current = false
      })
  }, [api, sessionId, agentId, onNotice])

  const composer =
    parentThreadId === undefined
      ? { working, restored, onSend: handleSend, onStop: working ? handleStop : undefined }
      : undefined

  return { composer, stagedRows, queued }
}
