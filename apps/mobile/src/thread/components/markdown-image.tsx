import { ETextRole, ETextTone, Spinner, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Image, type ImageLoadEventData } from 'expo-image'
import { useState } from 'react'
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native'

import { type IImageFrame, imageFrameOf } from './markdown-image-frame'
import { useImageOpener } from './transcript-gallery'

export const ImageNotAvailable = () => (
  <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.failed}>
    Image not available
  </Text>
)

export const MarkdownImage = ({
  source,
  alt,
  galleryId,
}: {
  source: string
  alt: string
  galleryId: string
}) => {
  const theme = useTheme()
  const openImage = useImageOpener()
  const [boxWidth, setBoxWidth] = useState(0)
  const [natural, setNatural] = useState<IImageFrame | null>(null)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const label = alt.trim() === '' ? 'Image' : alt
  const frame =
    boxWidth === 0
      ? null
      : imageFrameOf({
          width: natural?.width ?? 0,
          height: natural?.height ?? 0,
          contentWidth: boxWidth,
        })

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = Math.round(event.nativeEvent.layout.width)
    if (width > 0) setBoxWidth(width)
  }

  const handleLoad = (event: ImageLoadEventData) => {
    setLoaded(true)
    setNatural({ width: event.source.width, height: event.source.height })
  }

  const handleError = () => setFailed(true)

  const handlePress = () => openImage({ id: galleryId, photo: { uri: source, name: label } })

  if (failed) return <ImageNotAvailable />

  return (
    <View style={styles.measure} onLayout={handleLayout}>
      {frame === null ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${label}`}
          onPress={handlePress}
          style={[
            styles.frame,
            frame,
            { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.04 }) },
          ]}
        >
          <Image
            source={{ uri: source }}
            contentFit="contain"
            style={styles.picture}
            onLoad={handleLoad}
            onError={handleError}
            accessibilityLabel={label}
          />
          {loaded ? null : (
            <View style={styles.placeholder}>
              <Spinner color={theme.mutedForeground} size={16} />
            </View>
          )}
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius(1),
    overflow: 'hidden',
  },
  measure: {
    width: '100%',
  },
  picture: {
    height: '100%',
    width: '100%',
  },
  placeholder: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  failed: {
    fontStyle: 'italic',
  },
})
