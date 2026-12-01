import type { Attachment } from '@dltech/atlas-core'

import { type AttachmentView, viewsOf } from './attachment-views'

export type CapturedReferences = {
  bySource: ReadonlyMap<string, AttachmentView>
  standalone: AttachmentView[]
}

export const capturedReferencesOf = (args: {
  attachments: readonly Attachment[]
  sources: ReadonlyMap<string, string>
}): CapturedReferences => {
  const views = viewsOf({ attachments: args.attachments, sources: args.sources })
  const bySource = new Map<string, AttachmentView>()
  const standalone: AttachmentView[] = []
  args.attachments.forEach((attachment, index) => {
    const view = views[index]
    if (view === undefined) return
    if (attachment.reference === true && attachment.source !== undefined) {
      bySource.set(attachment.source, view)
      if (view.image && view.uri !== undefined) standalone.push(view)
      return
    }
    standalone.push(view)
  })
  return { bySource, standalone }
}
