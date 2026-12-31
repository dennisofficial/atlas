import {
  EVideoSource,
  videoSourceOf,
  videoSourceOnError,
  videoSourceOnLoaded,
  videoSourceOnRenewed,
  videoSourceOnUrl,
} from '@dltech/atlas-client/transcript'
import { ETextRole, ETextTone, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { useEventListener } from 'expo'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useRef, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { type IImageFrame, imageFrameOf } from './markdown-image-frame'

export const VideoNotPlayable = () => (
  <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.failed}>
    Video could not play
  </Text>
)

export const MarkdownVideo = ({
  url,
  alt,
  renew,
}: {
  url: string
  alt: string
  renew: () => Promise<string | undefined>
}) => {
  const theme = useTheme()
  const [held, setHeld] = useState(() => videoSourceOf(url))
  const [boxWidth, setBoxWidth] = useState(0)
  const [natural, setNatural] = useState<IImageFrame | null>(null)
  const resume = useRef<{ at: number; playing: boolean } | null>(null)
  const source = videoSourceOnUrl({ source: held, url })
  if (source !== held) setHeld(source)
  const player = useVideoPlayer(source.url)

  useEventListener(player, 'sourceLoad', ({ availableVideoTracks }) => {
    const size = availableVideoTracks[0]?.size
    if (size !== undefined) setNatural({ width: size.width, height: size.height })
    setHeld(videoSourceOnLoaded)
    const from = resume.current
    resume.current = null
    if (from === null) return
    player.currentTime = from.at
    if (from.playing) player.play()
  })

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'error') return
    const next = videoSourceOnError(source)
    setHeld(next)
    if (next.state !== EVideoSource.Renewing) return
    resume.current = { at: player.currentTime, playing: player.playing }
    void renew()
      .catch(() => undefined)
      .then((fresh) => setHeld((current) => videoSourceOnRenewed({ source: current, url: fresh })))
  })

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width)
    if (width > 0) setBoxWidth(width)
  }

  if (source.state === EVideoSource.Failed) return <VideoNotPlayable />
  const frame = imageFrameOf({
    width: natural?.width ?? 0,
    height: natural?.height ?? 0,
    contentWidth: boxWidth,
  })
  return (
    <View style={styles.measure} onLayout={handleLayout}>
      {boxWidth === 0 ? null : (
        <VideoView
          player={player}
          nativeControls
          contentFit="contain"
          accessibilityLabel={alt.trim() === '' ? 'Video' : alt}
          style={[
            styles.frame,
            frame,
            { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.04 }) },
          ]}
        />
      )}
    </View>
  )
}

export const CapturedMarkdownVideo = ({
  url,
  alt,
  threadId,
  pathname,
}: {
  url: string
  alt: string
  threadId: string | undefined
  pathname: string | undefined
}) => {
  const { api } = useAuth()
  const renew = async () => {
    if (api === undefined || threadId === undefined || pathname === undefined) return undefined
    const reply = await api.composerUploads.download.mutate({ threadId, pathname })
    return reply.found ? reply.downloadUrl : undefined
  }
  return <MarkdownVideo url={url} alt={alt} renew={renew} />
}

export const ContextMarkdownVideo = ({
  url,
  alt,
  sessionId,
  path,
}: {
  url: string
  alt: string
  sessionId: string
  path: string
}) => {
  const { api } = useAuth()
  const renew = async () => {
    const file = (await api?.contextMirror.read.query({ sessionId, path }))?.file
    return file?.type === 'video' ? file.url : undefined
  }
  return <MarkdownVideo url={url} alt={alt} renew={renew} />
}

const styles = StyleSheet.create({
  failed: {
    fontStyle: 'italic',
  },
  frame: {
    borderRadius: radius(1),
    overflow: 'hidden',
  },
  measure: {
    width: '100%',
  },
})
