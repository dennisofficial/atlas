import { attachmentSourceOf } from '@dltech/atlas-client/transcript'
import { inlineData, isImage, type Attachment } from '@dltech/atlas-core'
import React from 'react'

import { useClickRegion } from '../../hooks/use-click-region'
import { attachmentDownloadUrlOf } from '../../attachment-download-store'
import { defaultOpenImage, openTarget } from '../../open-image'
import { saidImageText } from '../../said-images'
import { glyph, theme, TRANSCRIPT_INSET } from '../../theme'

const iconOf = (attachment: Attachment): string => (isImage(attachment) ? glyph.image : glyph.file)

const labelOf = (attachment: Attachment): string =>
  isImage(attachment) ? saidImageText(attachment) : attachment.name

const openDefault = (url: string): void => {
  openTarget({ target: url })
}

function SaidAttachmentChip(props: {
  attachment: Attachment
  onOpenUrl?: (url: string) => void
}): React.ReactNode {
  const { attachment, onOpenUrl } = props
  const data = inlineData(attachment)
  const source = attachmentSourceOf(attachment)
  const open = onOpenUrl ?? openDefault
  const handleOpen = (): void => {
    if (data !== undefined) {
      defaultOpenImage({ path: attachment.name, mediaType: attachment.mediaType, data })
      return
    }
    if (source.kind !== 'upload') return
    void attachmentDownloadUrlOf(source.pathname).then((url) => {
      if (url !== undefined) open(url)
    })
  }
  const region = useClickRegion(
    data !== undefined || source.kind === 'upload' ? handleOpen : undefined,
  )
  return (
    <box
      backgroundColor={region.hovered ? theme.hoverBg : theme.selectedBg}
      flexShrink={0}
      {...region.handlers}
    >
      <text fg={theme.body}>{` ${iconOf(attachment)} ${labelOf(attachment)} `}</text>
    </box>
  )
}

export function SaidAttachments(props: {
  attachments: readonly Attachment[]
  onOpenUrl?: (url: string) => void
}): React.ReactNode {
  if (props.attachments.length === 0) return null
  return (
    <box
      flexDirection="row"
      flexWrap="wrap"
      gap={1}
      flexShrink={0}
      paddingLeft={TRANSCRIPT_INSET}
      marginBottom={1}
    >
      {props.attachments.map((attachment) => (
        <SaidAttachmentChip
          key={attachment.id}
          attachment={attachment}
          {...(props.onOpenUrl === undefined ? {} : { onOpenUrl: props.onOpenUrl })}
        />
      ))}
    </box>
  )
}
