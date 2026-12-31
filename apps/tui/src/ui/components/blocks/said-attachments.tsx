import { inlineData, isImage, type Attachment } from '@dltech/atlas-core'
import React from 'react'

import { useClickRegion } from '../../hooks/use-click-region'
import { attachmentSourceUrlOf, remoteSourceOf } from '../../attachment-download-store'
import { defaultOpenImage, openTarget } from '../../open-image'
import { defaultSaveEnvironment, isSavable, type SaveEnvironment } from '../../save-attachment'
import { requestSave, useIsSaving } from '../../save-attachment-store'
import { saidImageText } from '../../said-images'
import { glyph, theme, TRANSCRIPT_INSET } from '../../theme'

const iconOf = (attachment: Attachment): string => (isImage(attachment) ? glyph.image : glyph.file)

const labelOf = (attachment: Attachment): string =>
  isImage(attachment) ? saidImageText(attachment) : attachment.name

const openDefault = (url: string): void => {
  openTarget({ target: url })
}

function SaveAttachmentControl(props: {
  attachment: Attachment
  environment?: SaveEnvironment
}): React.ReactNode {
  const { attachment, environment } = props
  const saving = useIsSaving(attachment)
  const handleSave = (): void => {
    void requestSave({ attachment, environment: environment ?? defaultSaveEnvironment() })
  }
  const region = useClickRegion(handleSave)
  return (
    <box
      backgroundColor={region.hovered ? theme.hoverBg : theme.selectedBg}
      flexShrink={0}
      {...region.handlers}
    >
      <text fg={theme.meta}>{` ${saving ? glyph.busy : glyph.download} `}</text>
    </box>
  )
}

function SaidAttachmentChip(props: {
  attachment: Attachment
  allowLive: boolean
  onOpenUrl?: (url: string) => void
  saveEnvironment?: SaveEnvironment
}): React.ReactNode {
  const { attachment, allowLive, onOpenUrl, saveEnvironment } = props
  const data = inlineData(attachment)
  const remote = remoteSourceOf({ attachment, allowLive })
  const open = onOpenUrl ?? openDefault
  const handleOpen = (): void => {
    if (data !== undefined) {
      defaultOpenImage({ path: attachment.name, mediaType: attachment.mediaType, data })
      return
    }
    if (remote === undefined) return
    void attachmentSourceUrlOf(remote).then((url) => {
      if (url !== undefined) open(url)
    })
  }
  const region = useClickRegion(data !== undefined || remote !== undefined ? handleOpen : undefined)
  return (
    <box flexDirection="row" maxWidth="100%">
      <box
        backgroundColor={region.hovered ? theme.hoverBg : theme.selectedBg}
        flexShrink={1}
        {...region.handlers}
      >
        <text fg={theme.body}>{` ${iconOf(attachment)} ${labelOf(attachment)} `}</text>
      </box>
      {isSavable(attachment) && (
        <SaveAttachmentControl
          attachment={attachment}
          {...(saveEnvironment === undefined ? {} : { environment: saveEnvironment })}
        />
      )}
    </box>
  )
}

export function SaidAttachments(props: {
  attachments: readonly Attachment[]
  allowLive?: boolean
  onOpenUrl?: (url: string) => void
  saveEnvironment?: SaveEnvironment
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
          allowLive={props.allowLive ?? false}
          {...(props.onOpenUrl === undefined ? {} : { onOpenUrl: props.onOpenUrl })}
          {...(props.saveEnvironment === undefined
            ? {}
            : { saveEnvironment: props.saveEnvironment })}
        />
      ))}
    </box>
  )
}
