'use client'

import type { LocalImageProps } from '@dltech/atlas-ui/ai/message-response'
import { isRemoteImageSource } from '@dltech/atlas-ui/ai/message-response'
import { EMessageImageSize, MessageImageThumb } from '@dltech/atlas-ui/ai/message-images'

import { useContextFile } from '@/features/sessions/data/context-files'
import { contextPathOf } from '@/features/sessions/panel/pane-open'

import { EAttachmentSourceState } from '../data/use-attachment-views'
import { CaptureRetry } from './capture-retry'
import { useCapturedSource, type CapturedSource } from './captured-sources'
import { useToolPictureSession } from './tool-picture-session'

export const IMAGE_NOT_AVAILABLE = 'Image not available'

function ImagePending() {
  return (
    <span
      data-slot="local-image-pending"
      aria-busy="true"
      className="block h-48 w-64 max-w-full animate-pulse rounded-lg bg-muted"
    />
  )
}

function ImageNotShown({
  path,
  reason,
  onRetry,
}: {
  path: string
  reason: string
  onRetry?: (() => void) | undefined
}) {
  return (
    <span
      data-slot="local-image-missing"
      className="my-2 flex flex-col gap-0.5 text-muted-foreground text-xs"
    >
      <span>{reason}</span>
      <code className="break-all">{path}</code>
      {onRetry === undefined ? null : <CaptureRetry onRetry={onRetry} />}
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
  if (data === undefined || data.file.type === 'pending') return <ImagePending />
  if (data.file.type !== 'image') return <ImageNotShown path={props.path} reason="Not an image" />
  return (
    <MessageImageThumb
      image={{ id: props.path, src: data.file.url, alt: props.alt || props.contextPath }}
      size={EMessageImageSize.Preview}
    />
  )
}

function CapturedImage(props: {
  captured: CapturedSource & { uri: string }
  path: string
  alt: string
}) {
  return (
    <MessageImageThumb
      image={{
        id: props.captured.attachment.id,
        src: props.captured.uri,
        alt: props.alt || props.captured.attachment.name || props.path,
      }}
      size={EMessageImageSize.Preview}
    />
  )
}

export function TranscriptLocalImage({ path, alt }: LocalImageProps) {
  const captured = useCapturedSource(path)
  const sessionId = useToolPictureSession()
  if (captured !== undefined) {
    if (captured.status === EAttachmentSourceState.Failed)
      return <ImageNotShown path={path} reason="Image could not load" onRetry={captured.retry} />
    if (captured.uri === undefined) return <ImagePending />
    return <CapturedImage captured={{ ...captured, uri: captured.uri }} path={path} alt={alt} />
  }
  if (isRemoteImageSource(path)) return <ImageNotShown path={path} reason={IMAGE_NOT_AVAILABLE} />
  const contextPath = sessionId === null ? undefined : contextPathOf({ path, sessionId })
  if (sessionId === null || contextPath === undefined)
    return <ImageNotShown path={path} reason={IMAGE_NOT_AVAILABLE} />
  return <ContextImage sessionId={sessionId} contextPath={contextPath} path={path} alt={alt} />
}
