import { attachmentsOf, mediaFilesOf, uploadsOf } from '../../attachments'
import {
  agentSaid,
  envelopeOf,
  laneNameOf,
  operatorSaid,
  replyHintOf,
} from '../../context/envelope'
import { EMessageOrigin, saidBy } from '../../events/body'
import type { EventOfType } from '../../events/envelope'
import type { UserContentPart } from '../../message/parts'
import type { UploadPlacement } from '../../uploads/placement'
import { attachedFilesBlock, SENDER_ATTACHED } from './attached-files-block'
import { attachmentPartsOf, type DeliveryContext } from './attachment-parts'

export function saidContent({
  event,
  placements,
  delivery,
}: {
  event: EventOfType<'user-said'>
  placements: ReadonlyMap<string, UploadPlacement> | undefined
  delivery: DeliveryContext
}): UserContentPart[] {
  const attachments = attachmentsOf(event)
  const { shown, named, shownFiles } = attachmentPartsOf({ attachments, delivery })
  const uploads = uploadsOf(attachments)
  const mediaFiles = mediaFilesOf(attachments)

  const said = [event.text, ...named].join('\n')
  const from = saidBy(event)
  const fromOperator = from === EMessageOrigin.Operator && event.sender === undefined
  const text =
    event.lane !== undefined
      ? envelopeOf({ lane: event.lane, source: event.sender?.session, body: said })
      : fromOperator
        ? operatorSaid({ text: said })
        : agentSaid({
            from: laneNameOf({ origin: from, sender: event.sender?.session }).phrase,
            text: replyHintOf({ from, sender: event.sender?.session, said }),
          })

  return [
    { type: 'text', text },
    ...(uploads.length === 0 && mediaFiles.length === 0
      ? []
      : [
          {
            type: 'text' as const,
            text: attachedFilesBlock({
              uploads,
              mediaFiles,
              placements,
              shownFiles,
              intro: fromOperator ? undefined : SENDER_ATTACHED,
            }),
          },
        ]),
    ...shown,
  ]
}
