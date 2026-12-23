import { projectInitialOf, projectPictureUrlOf } from '@dltech/atlas-client/session'
import { EFontWeight, ETextRole, Text, useTheme } from '@dltech/atlas-ui-native'
import { Image } from 'expo-image'
import { useState } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'

enum EPicture {
  Loading = 'loading',
  Shown = 'shown',
  Failed = 'failed',
}

const AVATAR_SIZE = 40
const AVATAR_RADIUS = 10

export const ProjectAvatar = ({
  name,
  repo,
  photoUrl,
}: {
  name: string
  repo: string | null
  photoUrl: string | null | undefined
}) => {
  const theme = useTheme()
  const [picture, setPicture] = useState<EPicture>(EPicture.Loading)
  const source = projectPictureUrlOf({
    photoUrl,
    repo,
    pixels: PixelRatio.getPixelSizeForLayoutSize(AVATAR_SIZE),
  })
  const handleLoad = () => setPicture(EPicture.Shown)
  const handleError = () => setPicture(EPicture.Failed)
  const showsPicture = source !== null && picture !== EPicture.Failed
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.frame, { backgroundColor: theme.muted, borderColor: theme.border }]}
    >
      {showsPicture && picture === EPicture.Shown ? null : (
        <Text size={ETextRole.Sm} weight={EFontWeight.Semibold}>
          {projectInitialOf(name)}
        </Text>
      )}
      {!showsPicture ? null : (
        <Image
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={120}
          onLoad={handleLoad}
          onError={handleError}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    alignItems: 'center',
    borderRadius: AVATAR_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    height: AVATAR_SIZE,
    justifyContent: 'center',
    overflow: 'hidden',
    width: AVATAR_SIZE,
  },
})
