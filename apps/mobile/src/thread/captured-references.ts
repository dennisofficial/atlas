import { EAttachmentStore, isVideo, type Attachment } from '@dltech/atlas-core'

import { type AttachmentView, viewsOf } from './attachment-views'

type CapturedView = AttachmentView & {
  saved: boolean
  video: boolean
  pathname: string | undefined
}

export type CapturedReferences = {
  bySource: ReadonlyMap<string, CapturedView>
  standalone: AttachmentView[]
}

export const capturedReferencesOf = (args: {
  attachments: readonly Attachment[]
  sources: ReadonlyMap<string, string>
}): CapturedReferences => {
  const views = viewsOf({ attachments: args.attachments, sources: args.sources })
  const bySource = new Map<string, CapturedView>()
  const standalone: AttachmentView[] = []
  args.attachments.forEach((attachment, index) => {
    const view = views[index]
    if (view === undefined) return
    if (attachment.reference === true && attachment.source !== undefined) {
      const { content } = attachment
      const pathname = content.store === EAttachmentStore.Upload ? content.pathname : undefined
      bySource.set(attachment.source, {
        ...view,
        saved: content.store === EAttachmentStore.Upload,
        video: isVideo(attachment),
        pathname,
      })
      if (view.image && view.uri !== undefined) standalone.push(view)
      return
    }
    standalone.push(view)
  })
  return { bySource, standalone }
}
