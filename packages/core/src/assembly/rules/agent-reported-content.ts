import { attachmentsOf, mediaFilesOf, uploadsOf } from '../../attachments'
import type { SaidMediaFile } from '../../attachments/media-files'
import type { SaidUpload } from '../../attachments/legacy-said'
import type { EventOfType } from '../../events/envelope'
import type { UserContentPart } from '../../message/parts'
import type { UploadPlacement } from '../../uploads/placement'
import { agentReportedBlock } from './agent-reported-block'
import { attachedFilesBlock, SENDER_ATTACHED } from './attached-files-block'
import { attachmentPartsOf, type DeliveryContext } from './attachment-parts'

export function agentReportedContent({
  event,
  delivery,
}: {
  event: EventOfType<'agent-reported'>
  delivery: DeliveryContext
}): UserContentPart[] {
  const attachments = attachmentsOf(event)
  const { shown, named, shownFiles } = attachmentPartsOf({ attachments, delivery })
  const files = filesBlock({
    uploads: uploadsOf(attachments),
    mediaFiles: mediaFilesOf(attachments),
    named,
    placements: delivery.placements,
    shownFiles,
  })

  return [
    { type: 'text', text: agentReportedBlock(event) },
    ...(files === undefined ? [] : [{ type: 'text' as const, text: files }]),
    ...shown,
  ]
}

function filesBlock({
  uploads,
  mediaFiles,
  named,
  placements,
  shownFiles,
}: {
  uploads: readonly SaidUpload[]
  mediaFiles: readonly SaidMediaFile[]
  named: readonly string[]
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  shownFiles: ReadonlySet<string>
}): string | undefined {
  if (uploads.length === 0 && mediaFiles.length === 0 && named.length === 0) return undefined
  return attachedFilesBlock({
    uploads,
    mediaFiles,
    placements,
    shownFiles,
    named,
    intro: SENDER_ATTACHED,
  })
}
