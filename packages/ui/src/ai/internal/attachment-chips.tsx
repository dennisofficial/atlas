import { AttachmentGroup } from '#components/attachment'
import { type PromptAttachment, PromptAttachmentChip } from '../prompt-attachment-chip'

export interface AttachmentChipsProps {
  attachments: PromptAttachment[]
  onRemove?: (id: string) => void
  onRetry?: (id: string) => void
  className?: string
}

export function AttachmentChips({
  attachments,
  onRemove,
  onRetry,
  className,
}: AttachmentChipsProps) {
  return (
    <AttachmentGroup className={className}>
      {attachments.map((attachment) => (
        <PromptAttachmentChip
          key={attachment.id}
          attachment={attachment}
          onRemove={onRemove}
          onRetry={onRetry}
        />
      ))}
    </AttachmentGroup>
  )
}
