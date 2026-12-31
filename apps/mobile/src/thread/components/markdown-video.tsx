import { ETextRole, ETextTone, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { VideoView } from 'expo-video'
import { useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { imageFrameOf } from './markdown-image-frame'
import { useRenewingPlayer } from './use-renewing-player'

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
  const [boxWidth, setBoxWidth] = useState(0)
  const { player, natural, failed } = useRenewingPlayer({ url, renew })

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width)
    if (width > 0) setBoxWidth(width)
  }

  if (failed) return <VideoNotPlayable />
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
