import { radius } from '@dltech/atlas-ui/tokens'
import { useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { Image } from 'expo-image'
import { Pressable, StyleSheet } from 'react-native'

import { pictureBoxOf, type ToolPictureView } from '../tool-pictures'
import { useImageOpener } from './transcript-gallery'
import { useMediaUrls } from './use-media-urls'

export const ToolPicture = ({
  picture,
  sessionId,
}: {
  picture: ToolPictureView
  sessionId: string | undefined
}) => {
  const theme = useTheme()
  const uri = useMediaUrls({ sessionId, hashes: [picture.hash] }).get(picture.hash)
  const openImage = useImageOpener()

  const handlePress = () => {
    openImage({
      id: picture.id,
      photo: {
        uri,
        name: picture.alt,
        mediaType: picture.mediaType,
        size: picture.size,
        width: picture.width,
        height: picture.height,
      },
    })
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${picture.alt}`}
      disabled={uri === undefined}
      onPress={handlePress}
      style={[
        styles.frame,
        pictureBoxOf(picture),
        { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.04 }) },
      ]}
    >
      {uri === undefined ? null : (
        <Image
          source={{ uri }}
          contentFit="cover"
          style={styles.picture}
          accessibilityLabel={picture.alt}
        />
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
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
