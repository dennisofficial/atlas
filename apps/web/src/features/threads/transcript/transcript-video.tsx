'use client'

import {
  EVideoSource,
  videoSourceOf,
  videoSourceOnError,
  videoSourceOnLoaded,
  videoSourceOnRenewed,
  videoSourceOnUrl,
} from '@dltech/atlas-client/transcript'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { useRef, useState } from 'react'

import { DownloadButton } from '@/features/sessions/downloads/download-button'

import { MediaNotShown } from './media-not-shown'

export const VIDEO_NOT_PLAYABLE = 'Video could not play'

export function TranscriptVideo(props: {
  url: string
  path: string
  label: string
  renew: () => Promise<string | undefined>
  download?: (() => Promise<void>) | undefined
}) {
  const [held, setHeld] = useState(() => videoSourceOf(props.url))
  const [measured, setMeasured] = useState(false)
  const element = useRef<HTMLVideoElement>(null)
  const resume = useRef<{ at: number; playing: boolean } | null>(null)
  const source = videoSourceOnUrl({ source: held, url: props.url })
  if (source !== held) setHeld(source)

  const handleError = () => {
    const next = videoSourceOnError(source)
    setHeld(next)
    if (next.state !== EVideoSource.Renewing) return
    const video = element.current
    if (video !== null) resume.current = { at: video.currentTime, playing: !video.paused }
    props
      .renew()
      .catch(() => undefined)
      .then((url) => setHeld((current) => videoSourceOnRenewed({ source: current, url })))
  }

  const handleLoadedMetadata = () => {
    setMeasured(true)
    setHeld(videoSourceOnLoaded)
    const video = element.current
    const from = resume.current
    resume.current = null
    if (video === null || from === null) return
    video.currentTime = from.at
    if (from.playing) void video.play().catch(() => undefined)
  }

  const downloadLabel = `Download ${props.label}`
  if (source.state === EVideoSource.Failed)
    return (
      <span className="flex items-center gap-2">
        <MediaNotShown path={props.path} reason={VIDEO_NOT_PLAYABLE} />
        {props.download === undefined ? null : (
          <DownloadButton label={downloadLabel} run={props.download} />
        )}
      </span>
    )
  return (
    <span
      className={cn(
        'group/video relative my-2 block w-fit max-w-full',
        !measured && 'w-full max-w-lg',
      )}
    >
      {/* biome-ignore lint/a11y/useMediaCaption: a clip the agent shows carries no caption track */}
      <video
        ref={element}
        data-slot="local-video"
        src={source.url}
        aria-label={props.label}
        controls
        playsInline
        preload="metadata"
        onError={handleError}
        onLoadedMetadata={handleLoadedMetadata}
        className={cn(
          'block max-h-96 max-w-full rounded-lg bg-muted ring-1 ring-foreground/10',
          !measured && 'aspect-video w-full',
        )}
      />
      {props.download === undefined ? null : (
        <DownloadButton
          variant="secondary"
          label={downloadLabel}
          run={props.download}
          className="absolute top-2 right-2 opacity-0 transition-opacity group-hover/video:opacity-100 focus-visible:opacity-100 aria-busy:opacity-100 [@media(hover:none)]:opacity-100"
        />
      )}
    </span>
  )
}
