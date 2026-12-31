'use client'

import type { LocalImageProps } from '@dltech/atlas-ui/ai/message-response'
import { isVideo } from '@dltech/atlas-core'
import { isRemoteImageSource } from '@dltech/atlas-ui/ai/message-response'
import { EMessageImageSize, MessageImageThumb } from '@dltech/atlas-ui/ai/message-images'

import { downloadAttachment, downloadContextFile } from '@/features/sessions/downloads/downloads'
import { useContextFile } from '@/features/sessions/data/context-files'
import { contextPathOf } from '@/features/sessions/panel/pane-open'

import { EAttachmentSourceState } from '../data/use-attachment-views'
import { useCapturedSource, type CapturedSource } from './captured-sources'
import { MediaNotShown } from './media-not-shown'
import { useToolPictureSession } from './tool-picture-session'
import { TranscriptVideo } from './transcript-video'

export const IMAGE_NOT_AVAILABLE = 'Image not available'

function MediaPending() {
  return (
    <span
      data-slot="local-image-pending"
      aria-busy="true"
      className="block h-48 w-64 max-w-full animate-pulse rounded-lg bg-muted"
    />
  )
}

function ContextMedia(props: {
  sessionId: string
  contextPath: string
  path: string
  alt: string
}) {
  const { data, isError, refetch } = useContextFile({
    sessionId: props.sessionId,
    path: props.contextPath,
  })
  const label = props.alt || props.contextPath
  if (data?.file.type === 'video') {
    const renew = async () => {
      const { file } = (await refetch({ throwOnError: true })).data ?? {}
      return file?.type === 'video' ? file.url : undefined
    }
    const download = () =>
      downloadContextFile({ sessionId: props.sessionId, path: props.contextPath })
    return (
      <TranscriptVideo
        url={data.file.url}
        path={props.path}
        label={label}
        renew={renew}
        download={download}
      />
    )
  }
  if (isError) return <MediaNotShown path={props.path} reason="Image could not load" />
  if (data === undefined || data.file.type === 'pending') return <MediaPending />
  if (data.file.type !== 'image')
    return <MediaNotShown path={props.path} reason="Not an image or a video" />
  return (
    <MessageImageThumb
      image={{ id: props.path, src: data.file.url, alt: label }}
      size={EMessageImageSize.Preview}
    />
  )
}

function CapturedMedia(props: {
  captured: CapturedSource & { uri: string }
  sessionId: string | null
  path: string
  alt: string
}) {
  const { attachment, renew, uri } = props.captured
  const { sessionId } = props
  const label = props.alt || attachment.name || props.path
  const download =
    sessionId === null ? undefined : () => downloadAttachment({ sessionId, attachment })
  if (isVideo(attachment))
    return (
      <TranscriptVideo
        url={uri}
        path={props.path}
        label={label}
        renew={renew}
        download={download}
      />
    )
  return (
    <MessageImageThumb
      image={{ id: attachment.id, src: uri, alt: label }}
      size={EMessageImageSize.Preview}
    />
  )
}

export function TranscriptLocalImage({ path, alt }: LocalImageProps) {
  const captured = useCapturedSource(path)
  const sessionId = useToolPictureSession()
  if (captured !== undefined) {
    if (captured.status === EAttachmentSourceState.Failed)
      return (
        <MediaNotShown
          path={path}
          reason={isVideo(captured.attachment) ? 'Video could not load' : 'Image could not load'}
          onRetry={captured.retry}
        />
      )
    if (captured.uri === undefined) return <MediaPending />
    return (
      <CapturedMedia
        captured={{ ...captured, uri: captured.uri }}
        sessionId={sessionId}
        path={path}
        alt={alt}
      />
    )
  }
  if (isRemoteImageSource(path)) return <MediaNotShown path={path} reason={IMAGE_NOT_AVAILABLE} />
  const contextPath = sessionId === null ? undefined : contextPathOf({ path, sessionId })
  if (sessionId === null || contextPath === undefined)
    return <MediaNotShown path={path} reason={IMAGE_NOT_AVAILABLE} />
  return <ContextMedia sessionId={sessionId} contextPath={contextPath} path={path} alt={alt} />
}
