'use client'

import type { LocalImageProps } from '@dltech/atlas-ui/ai/message-response'
import { EMessageImageSize, MessageImageThumb } from '@dltech/atlas-ui/ai/message-images'

import { useContextFile } from '@/features/sessions/data/context-files'
import { contextPathOf } from '@/features/sessions/panel/pane-open'

import { useToolPictureSession } from './tool-picture-session'

function ImageNotShown({ path, reason }: { path: string; reason: string }) {
  return (
    <span data-slot="local-image-missing" className="text-muted-foreground text-xs italic">
      {reason}: <code>{path}</code>
    </span>
  )
}

function ContextImage(props: {
  sessionId: string
  contextPath: string
  path: string
  alt: string
}) {
  const { data, isError } = useContextFile({ sessionId: props.sessionId, path: props.contextPath })
  if (isError) return <ImageNotShown path={props.path} reason="Image could not load" />
  if (data === undefined || data.file.type === 'pending')
    return (
      <span
        data-slot="local-image-pending"
        aria-hidden
        className="block h-48 w-64 max-w-full animate-pulse rounded-lg bg-muted"
      />
    )
  if (data.file.type !== 'image') return <ImageNotShown path={props.path} reason="Not an image" />
  return (
    <MessageImageThumb
      image={{ id: props.path, src: data.file.url, alt: props.alt || props.contextPath }}
      size={EMessageImageSize.Preview}
    />
  )
}

export function TranscriptLocalImage({ path, alt }: LocalImageProps) {
  const sessionId = useToolPictureSession()
  const contextPath = sessionId === null ? undefined : contextPathOf({ path, sessionId })
  if (sessionId === null || contextPath === undefined)
    return <ImageNotShown path={path} reason="Only images in $ATLAS_CONTEXT_DIR show here" />
  return <ContextImage sessionId={sessionId} contextPath={contextPath} path={path} alt={alt} />
}
