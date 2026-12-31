import { ETextRole, ETextTone, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { VideoView } from 'expo-video'
import { useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { SaveAction } from '../files/save-action'
import type { TSaveResolver } from '../files/save-file'
import { capturedSaveSourceOf, sessionFileSaveSourceOf } from '../files/save-sources'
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
  save,
}: {
  url: string
  alt: string
  renew: () => Promise<string | undefined>
  save: TSaveResolver | undefined
}) => {
  const theme = useTheme()
  const [boxWidth, setBoxWidth] = useState(0)
  const { player, natural, failed } = useRenewingPlayer({ url, renew })

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width)
    if (width > 0) setBoxWidth(width)
  }

  const actions =
    save === undefined ? null : (
      <View style={styles.actions}>
        <SaveAction resolve={save} />
      </View>
    )
  if (failed) {
    return (
      <View style={styles.measure}>
        <VideoNotPlayable />
        {actions}
      </View>
    )
  }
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
      {actions}
    </View>
  )
}

export const CapturedMarkdownVideo = ({
  url,
  alt,
  name,
  threadId,
  pathname,
}: {
  url: string
  alt: string
  name: string
  threadId: string | undefined
  pathname: string | undefined
}) => {
  const { api } = useAuth()
  const renew = async () => {
    if (api === undefined || threadId === undefined || pathname === undefined) return undefined
    const reply = await api.composerUploads.download.mutate({ threadId, pathname })
    return reply.found ? reply.downloadUrl : undefined
  }
  const save =
    api === undefined || threadId === undefined || pathname === undefined
      ? undefined
      : () => capturedSaveSourceOf({ api, threadId, pathname, name })
  return <MarkdownVideo url={url} alt={alt} renew={renew} save={save} />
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
  const save =
    api === undefined ? undefined : () => sessionFileSaveSourceOf({ api, sessionId, path })
  return <MarkdownVideo url={url} alt={alt} renew={renew} save={save} />
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'flex-start',
    flexDirection: 'row',
  },
  failed: {
    fontStyle: 'italic',
  },
  frame: {
    borderRadius: radius(1),
    overflow: 'hidden',
  },
  measure: {
    gap: space(1),
    width: '100%',
  },
})
