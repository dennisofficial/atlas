import { attachmentFetchesOf } from '@dltech/atlas-client/transcript'
import type { Attachment } from '@dltech/atlas-core'
import type { MessageAttachment } from '@dltech/atlas-ui/ai/message-images'
import { useEffect, useMemo, useState } from 'react'

import { api, cloudCall } from '@/lib/api-client'

import { attachmentActivationOf } from './attachment-activation'
import { attachmentViewsOf } from './attachment-views'
import { mediaUrls } from './media-urls'

const NO_ATTACHMENTS: readonly Attachment[] = Object.freeze([])

export function useAttachmentViews(args: {
  sessionId: string | undefined
  attachments: readonly Attachment[] | undefined
}): readonly MessageAttachment[] {
  const { sessionId } = args
  const attachments = args.attachments ?? NO_ATTACHMENTS
  const fetches = attachmentFetchesOf(attachments)
  const key = fetches.map((fetch) => fetch.key).join(',')
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map())

  useEffect(() => {
    if (sessionId === undefined) return
    let cancelled = false
    const keep = (fetchKey: string, url: string) => {
      if (!cancelled) setUrls((previous) => new Map(previous).set(fetchKey, url))
    }
    for (const fetch of fetches) {
      if (fetch.kind === 'upload') {
        cloudCall(
          api.composerUploads.download.mutate({ threadId: sessionId, pathname: fetch.pathname }),
        )
          .then((reply) => {
            if (reply.found) keep(fetch.key, reply.downloadUrl)
          })
          .catch(() => undefined)
        continue
      }
      mediaUrls
        .urlOf({ sessionId, hash: fetch.hash })
        .then((url) => keep(fetch.key, url))
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [sessionId, key])

  const views = useMemo(() => attachmentViewsOf({ attachments, urls }), [attachments, urls])

  return useMemo(
    () =>
      views.map((view, index) => {
        const attachment = attachments[index]
        if (attachment === undefined || view.href === undefined) return view
        const onActivate = attachmentActivationOf({
          attachment,
          resolve: async (pathname) => {
            if (sessionId === undefined) return undefined
            const reply = await cloudCall(
              api.composerUploads.download.mutate({ threadId: sessionId, pathname }),
            )
            return reply.found ? reply.downloadUrl : undefined
          },
        })
        return onActivate === undefined ? view : { ...view, onActivate }
      }),
    [attachments, views, sessionId],
  )
}
