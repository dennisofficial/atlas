import {
  EVideoSource,
  type VideoSource,
  videoSourceOf,
  videoSourceOnError,
  videoSourceOnLoaded,
  videoSourceOnRenewed,
  videoSourceOnUrl,
} from '@dltech/atlas-client/transcript'
import { useEventListener } from 'expo'
import { useVideoPlayer } from 'expo-video'
import { useRef, useState } from 'react'

import type { IImageFrame } from './markdown-image-frame'
import { isUrlRefused } from './url-refused'

export const useRenewingPlayer = ({
  url,
  renew,
}: {
  url: string
  renew: () => Promise<string | undefined>
}) => {
  const [held, setHeld] = useState(() => videoSourceOf(url))
  const [natural, setNatural] = useState<IImageFrame | null>(null)
  const current = useRef(held)
  const loaded = useRef(false)
  const playing = useRef(false)
  const resume = useRef<{ at: number; playing: boolean } | null>(null)
  const source = videoSourceOnUrl({ source: held, url })
  if (source !== held) {
    current.current = source
    setHeld(source)
  }
  const player = useVideoPlayer(source.url)

  const move = (next: VideoSource) => {
    current.current = next
    setHeld(next)
  }

  const recover = (from: { at: number; playing: boolean }) => {
    loaded.current = false
    const next = videoSourceOnError(current.current)
    move(next)
    if (next.state !== EVideoSource.Renewing) return
    resume.current = from
    void renew()
      .catch(() => undefined)
      .then((fresh) => move(videoSourceOnRenewed({ source: current.current, url: fresh })))
  }

  const renewIfRefused = async (from: { at: number; playing: boolean }) => {
    const stalled = source.url
    if (!(await isUrlRefused(stalled))) return
    const { url: shown, state } = current.current
    if (shown !== stalled || state !== EVideoSource.Steady) return
    recover({ ...from, at: player.currentTime })
  }

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    playing.current = isPlaying
  })

  useEventListener(player, 'sourceLoad', ({ availableVideoTracks }) => {
    const size = availableVideoTracks[0]?.size
    if (size !== undefined) setNatural({ width: size.width, height: size.height })
    loaded.current = true
    move(videoSourceOnLoaded(source))
    const from = resume.current
    resume.current = null
    if (from === null) return
    player.currentTime = from.at
    if (from.playing) player.play()
  })

  useEventListener(player, 'statusChange', ({ status }) => {
    const from = { at: player.currentTime, playing: playing.current }
    if (status === 'error') recover(from)
    if (status === 'loading' && loaded.current) void renewIfRefused(from)
  })

  return { player, natural, failed: source.state === EVideoSource.Failed }
}
