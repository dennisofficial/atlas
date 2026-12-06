import { useTheme } from '@dltech/atlas-ui-native'
import { Image } from 'expo-image'
import { StyleSheet } from 'react-native'

export const ProjectPhoto = ({
  uri,
  size,
  cornerRadius,
}: {
  uri: string
  size: number
  cornerRadius: number
}) => {
  const theme = useTheme()
  return (
    <Image
      accessibilityIgnoresInvertColors
      source={{ uri }}
      contentFit="cover"
      transition={120}
      style={[
        styles.photo,
        { width: size, height: size, borderRadius: cornerRadius, backgroundColor: theme.muted },
      ]}
    />
  )
}

const styles = StyleSheet.create({
  photo: {
    overflow: 'hidden',
  },
})
