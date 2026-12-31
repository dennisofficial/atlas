import { useEffect, useMemo, useCallback, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

import type { Attachment, PendingInputsState } from '@dltech/atlas-core'
import {
  queuedMessagesOf,
  requestWithdraw,
  withdrawStore,
  type WithdrawApi,
} from '@dltech/atlas-client/session'
import {
  ESendState,
  optimisticPlacementOf,
  transcriptEventsOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'
import { cardedInboxIdsOf } from '@dltech/atlas-client/transcript'

import type { SessionNameOf, TranscriptRow } from '@/features/threads/data/transcript-items'
import { mediaUrls } from '@/features/threads/data/media-urls'
import { messageOf } from '@/features/threads/data/message-of'
import { EMPTY_SPAWN_FEED, type SpawnFeed } from '@/features/threads/data/transcript-spawn-feed'

import { sessionEventTypes } from '../registered-plugins'
import { mergeWithdrawnIntoDraft, type StagedMessage } from './queued-messages'
import { optimisticUserItemsOf, queuedRowsOf } from './queued-transcript'
import { sessionsApi } from './sessions-api'
import { settleMessages } from './staged-store'

export function useQueuedTranscript(args: {
  sessionId: string
  pending: PendingInputsState
  events: SessionSnapshot['events']
  foldable: SessionSnapshot['foldable']
  staged: readonly StagedMessage[]
  items: readonly TranscriptRow[]
  spawns?: SpawnFeed | undefined
  sessionNameOf?: SessionNameOf | undefined
  draft: string
  onDraftChange: (draft: string) => void
  onRestoreAttachments: (restored: {
    attachments: readonly Attachment[]
    previewOf: (hash: string) => Promise<string>
  }) => void
  api?: WithdrawApi
}) {
  const { sessionId, pending, events, foldable, staged, items: listed, draft } = args
  const { onDraftChange, onRestoreAttachments, sessionNameOf } = args
  const api = args.api ?? sessionsApi
  const spawns = args.spawns ?? EMPTY_SPAWN_FEED
  const subscribe = useCallback(
    (listener: () => void) => withdrawStore.subscribe({ sessionId, listener }),
    [sessionId],
  )
  const getIntents = useCallback(() => withdrawStore.intentsOf(sessionId), [sessionId])
  const intents = useSyncExternalStore(subscribe, getIntents, getIntents)
  const placement = useMemo(
    () => optimisticPlacementOf({ staged, events, pending }),
    [staged, events, pending],
  )
  const hiddenInboxIds = useMemo(
    () =>
      new Set([
        ...placement.hiddenInboxIds,
        ...intents.map((intent) => intent.targetInboxId),
        ...cardedInboxIdsOf({ agents: spawns.docked, shells: spawns.shells?.docked ?? [] }),
      ]),
    [placement, intents, spawns],
  )
  const transcriptEvents = useMemo(() => transcriptEventsOf(events, sessionEventTypes), [events])
  const rows = useMemo(
    () =>
      queuedRowsOf({
        pending,
        events: transcriptEvents,
        staged: placement.queue,
        hiddenInboxIds,
        ...(sessionNameOf === undefined ? {} : { sessionNameOf }),
      }),
    [pending, transcriptEvents, placement, hiddenInboxIds, sessionNameOf],
  )
  const items = useMemo(() => optimisticUserItemsOf(placement.transcript), [placement])
  const transcript = useMemo(() => [...listed, ...items], [listed, items])
  const queued = useMemo(() => queuedMessagesOf(pending), [pending])

  useEffect(() => {
    const settled = withdrawStore.takeSettlements({ sessionId, events: foldable })
    for (const entry of settled) {
      if (entry.status === 'refused') toast(entry.notice)
    }
  }, [sessionId, foldable, intents])

  useEffect(() => () => withdrawStore.clear(sessionId), [sessionId])

  const withdraw = async (params: { inboxId: string; restoreText: boolean }) => {
    const entry = queued.find((candidate) => candidate.id === params.inboxId)
    if (entry === undefined) return
    const request = requestWithdraw({
      api,
      intents: withdrawStore,
      target: { sessionId, targetInboxId: Number(entry.id) },
    })
    if (!request.recorded) return
    if (params.restoreText) {
      onDraftChange(mergeWithdrawnIntoDraft({ withdrawn: entry.text, draft }))
      if (entry.attachments.length > 0) {
        onRestoreAttachments({
          attachments: entry.attachments,
          previewOf: (hash) => mediaUrls.urlOf({ sessionId, hash }),
        })
      }
    }
    const outcome = await request.outcome
    if (outcome.kind === 'refused') toast(outcome.notice)
    if (outcome.kind === 'failed') toast.error(messageOf(outcome.failure))
  }

  const dropFailed = (params: { clientId: string; restoreText: boolean }): boolean => {
    const failed = staged.find(
      (entry) => entry.clientId === params.clientId && entry.sendState === ESendState.Failed,
    )
    if (failed === undefined) return false
    if (params.restoreText) {
      onDraftChange(mergeWithdrawnIntoDraft({ withdrawn: failed.text, draft }))
      if (failed.attachments.length > 0) {
        onRestoreAttachments({
          attachments: failed.attachments,
          previewOf: (hash) => mediaUrls.urlOf({ sessionId, hash }),
        })
      }
    }
    settleMessages({ sessionId, clientIds: new Set([failed.clientId]) })
    return true
  }

  const handleEdit = (inboxId: string) => {
    if (dropFailed({ clientId: inboxId, restoreText: true })) return
    void withdraw({ inboxId, restoreText: true })
  }
  const handleRemove = (inboxId: string) => {
    if (dropFailed({ clientId: inboxId, restoreText: false })) return
    void withdraw({ inboxId, restoreText: false })
  }

  return {
    transcript,
    queued: { rows, onEdit: handleEdit, onRemove: handleRemove },
  }
}
