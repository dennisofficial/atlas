import {
  type AttachmentSource,
  attachmentFetchesOf,
  attachmentSourceOf,
  needsTranscriptUrl,
} from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'
import type { MessageAttachment } from '@dltech/atlas-ui/ai/message-images'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { api, cloudCall } from '@/lib/api-client'

import { attachmentActivationOf } from './attachment-activation'
import { attachmentViewsOf } from './attachment-views'
import { mediaUrls } from './media-urls'

const NO_ATTACHMENTS: readonly Attachment[] = Object.freeze([])

export enum EAttachmentSourceState {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

export type AttachmentSourceQuery = {
  statusOf: (attachment: Attachment) => EAttachmentSourceState
  retry: (attachment: Attachment) => void
  renew: (attachment: Attachment) => Promise<string | undefined>
}

export type AttachmentSources = {
  views: readonly MessageAttachment[]
  query: AttachmentSourceQuery
}

type SourceState = { uri?: string | undefined; status: EAttachmentSourceState }

const freshUrlOf = async (args: {
  sessionId: string | undefined
  source: AttachmentSource
}): Promise<string | undefined> => {
  const { sessionId, source } = args
  if (source.kind === 'ready') return source.uri
  if (sessionId === undefined) return undefined
  if (source.kind === 'media') return await mediaUrls.urlOf({ sessionId, hash: source.hash })
  const reply = await cloudCall(
    api.composerUploads.download.mutate({ threadId: sessionId, pathname: source.pathname }),
  )
  return reply.found ? reply.downloadUrl : undefined
}

const urlsOf = (states: ReadonlyMap<string, SourceState>): ReadonlyMap<string, string> => {
  const urls = new Map<string, string>()
  for (const [key, state] of states) if (state.uri !== undefined) urls.set(key, state.uri)
  return urls
}

export function useAttachmentSources(args: {
  sessionId: string | undefined
  attachments: readonly Attachment[] | undefined
  renderSnapshotLinks?: boolean
}): AttachmentSources {
  const { sessionId } = args
  const attachments = args.attachments ?? NO_ATTACHMENTS
  const fetches = attachmentFetchesOf(
    args.renderSnapshotLinks ? attachments.filter(needsTranscriptUrl) : attachments,
  )
  const key = fetches.map((fetch) => fetch.key).join(',')
  const [states, setStates] = useState<ReadonlyMap<string, SourceState>>(new Map())
  const [attempts, setAttempts] = useState<ReadonlyMap<string, number>>(new Map())
  const attemptKey = [...attempts].map(([fetchKey, count]) => `${fetchKey}:${count}`).join(',')

  useEffect(() => {
    if (sessionId === undefined) return
    let cancelled = false
    const settle = (fetchKey: string, state: SourceState) => {
      if (!cancelled) setStates((previous) => new Map(previous).set(fetchKey, state))
    }
    for (const fetch of fetches) {
      freshUrlOf({ sessionId, source: fetch })
        .then((uri) =>
          settle(
            fetch.key,
            uri === undefined
              ? { status: EAttachmentSourceState.Failed }
              : { uri, status: EAttachmentSourceState.Ready },
          ),
        )
        .catch(() => settle(fetch.key, { status: EAttachmentSourceState.Failed }))
    }
    return () => {
      cancelled = true
    }
  }, [sessionId, key, attemptKey])

  const urls = useMemo(() => urlsOf(states), [states])
  const views = useMemo(() => attachmentViewsOf({ attachments, urls }), [attachments, urls])

  const statusOf = useCallback(
    (attachment: Attachment): EAttachmentSourceState => {
      const source = attachmentSourceOf(attachment)
      if (source.kind === 'ready') return EAttachmentSourceState.Ready
      return states.get(source.key)?.status ?? EAttachmentSourceState.Loading
    },
    [states],
  )

  const retry = useCallback((attachment: Attachment) => {
    const source = attachmentSourceOf(attachment)
    if (source.kind === 'ready') return
    setStates((previous) =>
      new Map(previous).set(source.key, { status: EAttachmentSourceState.Loading }),
    )
    setAttempts((previous) =>
      new Map(previous).set(source.key, (previous.get(source.key) ?? 0) + 1),
    )
  }, [])

  const decorated = useMemo(
    () =>
      views.map((view, index) => {
        const attachment = attachments[index]
        if (attachment === undefined || view.href === undefined) return view
        const onActivate = attachmentActivationOf({
          attachment,
          resolve: () => freshUrlOf({ sessionId, source: attachmentSourceOf(attachment) }),
        })
        return onActivate === undefined ? view : { ...view, onActivate }
      }),
    [attachments, views, sessionId],
  )

  const renew = useCallback(
    (attachment: Attachment) => freshUrlOf({ sessionId, source: attachmentSourceOf(attachment) }),
    [sessionId],
  )

  const query = useMemo(() => ({ statusOf, retry, renew }), [statusOf, retry, renew])

  return { views: decorated, query }
}

export const useAttachmentViews = (args: {
  sessionId: string | undefined
  attachments: readonly Attachment[] | undefined
}): readonly MessageAttachment[] => useAttachmentSources(args).views
