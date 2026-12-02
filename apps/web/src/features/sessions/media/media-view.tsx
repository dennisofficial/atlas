'use client'

import { type ContextMediaKind, EContextFileKind } from '@dltech/atlas-core'
import { ImageZoom } from '@dltech/atlas-ui/ai/image-zoom'

export function MediaView(props: {
  kind: ContextMediaKind
  src: string
  alt: string
  onError?: () => void
}) {
  if (props.kind === EContextFileKind.Image) {
    return <ImageZoom src={props.src} alt={props.alt} />
  }
  if (props.kind === EContextFileKind.Video) {
    return (
      <div data-media-stage className="flex h-full min-h-0 items-center justify-center">
        {/* biome-ignore lint/a11y/useMediaCaption: a media preview carries no caption track */}
        <video
          src={props.src}
          controls
          preload="metadata"
          playsInline
          onError={props.onError}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    )
  }
  return (
    <div data-media-stage className="flex h-full items-center justify-center">
      {/* biome-ignore lint/a11y/useMediaCaption: a media preview carries no caption track */}
      <audio src={props.src} controls onError={props.onError} className="w-full max-w-xl" />
    </div>
  )
}
