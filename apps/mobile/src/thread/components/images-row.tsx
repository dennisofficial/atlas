import { radius, space } from '@dltech/atlas-ui/tokens'
import { useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { Image } from 'expo-image'
import { useRef } from 'react'
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native'

import type { ImagesRow } from '../rows'
import { pictureBoxOf } from '../tool-pictures'
import { useImageCentreReport, useImageOpener } from './transcript-gallery'
import { useMediaUrls } from './use-media-urls'

export const ImagesRowView = ({
  row,
  sessionId,
}: {
  row: ImagesRow
  sessionId: string | undefined
}) => {
  const theme = useTheme()
  const urls = useMediaUrls({ sessionId, hashes: row.images.map((image) => image.hash) })
  const openImage = useImageOpener()
  const reportCentre = useImageCentreReport()
  const stackTop = useRef(0)

  const handleStackLayout = (event: LayoutChangeEvent) => {
    stackTop.current = event.nativeEvent.layout.y
  }

  const handleImageLayout = (args: { id: string; event: LayoutChangeEvent }) => {
    const { y, height } = args.event.nativeEvent.layout
    reportCentre?.({ id: args.id, y: stackTop.current + y + height / 2 })
  }

  return (
    <View style={styles.stack} onLayout={handleStackLayout}>
      {row.images.map((image) => {
        const uri = urls.get(image.hash)
        const box = pictureBoxOf(image)
        return (
          <Pressable
            key={image.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${image.alt}`}
            disabled={uri === undefined}
            onLayout={(event) => handleImageLayout({ id: image.id, event })}
            onPress={() => {
              if (uri === undefined) return
              openImage({
                id: image.id,
                photo: {
                  uri,
                  name: image.alt,
                  mediaType: image.mediaType,
                  size: image.size,
                  width: image.width,
                  height: image.height,
                },
              })
            }}
            style={[
              styles.frame,
              box,
              { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.04 }) },
            ]}
          >
            {uri === undefined ? null : (
              <Image
                source={{ uri }}
                contentFit="cover"
                style={styles.picture}
                accessibilityLabel={image.alt}
              />
            )}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: {
    alignItems: 'flex-start',
    gap: space(2),
  },
  frame: {
    borderRadius: radius(1),
    maxWidth: '100%',
    overflow: 'hidden',
  },
  picture: {
    height: '100%',
    width: '100%',
  },
})
