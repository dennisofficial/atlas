import { useRef, useState } from 'react'
import { toast } from 'sonner'

import { attachmentsOf } from '@dltech/atlas-core'
import { postInputOf } from '@dltech/atlas-client/session'
import { ESendState, placementOf } from '@dltech/atlas-client/stream'
import type { SessionPostInput } from '@dltech/atlas-protocol'

import { useComposerAttachments } from '@/features/threads/data/use-composer-attachments'
import { messageOf } from '@/features/threads/data/message-of'

import { sessionsApi } from './sessions-api'
import { markSendState, stagedOf } from './staged-store'
import { useSessionAttachments } from './use-session-attachments'
import type { StagedDraft } from './use-staged-messages'

type Submission = {
  text: string
  stage: (staged: StagedDraft) => void
  onSent: (text: string) => void
}

export function useSessionComposer(args: {
  sessionId: string
  working: boolean
  api?: { post(input: SessionPostInput): Promise<unknown> }
}) {
  const { sessionId, working } = args
  const [draft, setDraft] = useState('')
  const [lastSentClientId, setLastSentClientId] = useState<string | null>(null)
  const files = useComposerAttachments()
  const attachments = useSessionAttachments({ files })
  const deliveries = useRef<Promise<void>>(Promise.resolve())
  const apiRef = useRef<{ post(input: SessionPostInput): Promise<unknown> }>(
    args.api ?? sessionsApi,
  )
  apiRef.current = args.api ?? sessionsApi

  const deliver = (entry: StagedDraft): Promise<void> => {
    const turn = deliveries.current.then(() => post(entry))
    deliveries.current = turn
    return turn
  }

  const post = async (entry: StagedDraft): Promise<void> => {
    try {
      await apiRef.current.post({
        ...postInputOf({
          sessionId,
          text: entry.text,
          clientId: entry.clientId,
          media: entry.attachments,
          uploads: [],
        }),
        sentAt: entry.at,
      })
    } catch (failure) {
      if (!stagedOf(sessionId).some((staged) => staged.clientId === entry.clientId)) return
      markSendState({ sessionId, clientId: entry.clientId, sendState: ESendState.Failed })
      toast.error(messageOf(failure), {
        action: { label: 'Retry', onClick: () => void handleRetry(entry.clientId) },
      })
    }
  }

  const handleRetry = async (clientId: string): Promise<void> => {
    const entry = stagedOf(sessionId).find((staged) => staged.clientId === clientId)
    if (entry === undefined) return
    markSendState({ sessionId, clientId, sendState: ESendState.Sending })
    await deliver(entry)
  }

  const handleSubmit = async (submission: Submission) => {
    if (!attachments.checkSendable()) return
    const { media, uploads } = attachments
    if (submission.text.trim().length === 0 && media.length === 0 && uploads.length === 0) return
    const entry: StagedDraft = {
      clientId: crypto.randomUUID(),
      text: submission.text,
      attachments: [...media, ...attachmentsOf({ uploads })],
      placement: placementOf({ working }),
      at: new Date().toISOString(),
      sendState: ESendState.Sending,
    }
    submission.stage(entry)
    setLastSentClientId(entry.clientId)
    setDraft('')
    attachments.clear()
    submission.onSent(submission.text)
    await deliver(entry)
  }

  return { draft, setDraft, lastSentClientId, handleSubmit, handleRetry, attachments }
}
