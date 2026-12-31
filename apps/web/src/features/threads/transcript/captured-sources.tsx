'use client'

import type { Attachment } from '@dltech/atlas-core'
import type { MessageAttachment } from '@dltech/atlas-ui/ai/message-images'
import { createContext, useContext, useMemo, type ReactNode } from 'react'

import { EAttachmentSourceState, type AttachmentSourceQuery } from '../data/use-attachment-views'

export type CapturedSource = {
  attachment: Attachment
  uri: string | undefined
  status: EAttachmentSourceState
  activate: (() => void) | undefined
  retry: () => void
  renew: () => Promise<string | undefined>
}

const UNKNOWN_QUERY: AttachmentSourceQuery = {
  statusOf: () => EAttachmentSourceState.Loading,
  retry: () => undefined,
  renew: async () => undefined,
}

const NO_SOURCES: ReadonlyMap<string, CapturedSource> = new Map<string, CapturedSource>()
const CapturedSourcesContext = createContext<ReadonlyMap<string, CapturedSource>>(NO_SOURCES)

export function CapturedSourcesProvider({
  attachments,
  views,
  query = UNKNOWN_QUERY,
  children,
}: {
  attachments: readonly Attachment[] | undefined
  views: readonly MessageAttachment[]
  query?: AttachmentSourceQuery | undefined
  children: ReactNode
}) {
  const sources = useMemo(() => {
    const found = new Map<string, CapturedSource>()
    for (const [index, attachment] of (attachments ?? []).entries()) {
      const source = attachment.source
      if (source === undefined || found.has(source)) continue
      const view = views[index]
      const uri = view?.src ?? view?.href
      found.set(source, {
        attachment,
        uri,
        status: uri === undefined ? query.statusOf(attachment) : EAttachmentSourceState.Ready,
        activate: view?.onActivate,
        retry: () => query.retry(attachment),
        renew: () => query.renew(attachment),
      })
    }
    return found
  }, [attachments, views, query])
  return (
    <CapturedSourcesContext.Provider value={sources}>{children}</CapturedSourcesContext.Provider>
  )
}

export const useCapturedSource = (source: string): CapturedSource | undefined =>
  useContext(CapturedSourcesContext).get(source)
