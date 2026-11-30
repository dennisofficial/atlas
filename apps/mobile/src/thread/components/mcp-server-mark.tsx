import { Image } from 'expo-image'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { EFontWeight, ETextRole, Text, useIsDark, useTheme } from '@dltech/atlas-ui-native'

import { type McpIconUrls, mcpMarkSourceOf } from './mcp-mark-source'

const SIZE = 16
const RADIUS = 4

const Monogram = ({ server }: { server: string }) => {
  const theme = useTheme()
  const letter = server.trim().charAt(0).toUpperCase() || '?'
  return (
    <View
      accessible={false}
      style={[
        styles.mark,
        styles.monogram,
        { backgroundColor: theme.muted, borderColor: theme.border },
      ]}
    >
      <Text
        size={ETextRole.Xs}
        weight={EFontWeight.Medium}
        color={theme.mutedForeground}
        style={styles.letter}
      >
        {letter}
      </Text>
    </View>
  )
}

export const McpServerMark = ({
  server,
  icon,
}: {
  server: string
  icon?: McpIconUrls | undefined
}) => {
  const theme = useTheme()
  const dark = useIsDark()
  const [failed, setFailed] = useState<string | undefined>(undefined)
  const source = mcpMarkSourceOf({ icon, dark, failed })
  if (source === null) return <Monogram server={server} />

  return (
    <View accessible={false} style={styles.mark}>
      <Image
        source={{ uri: source }}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessible={false}
        onError={() => setFailed(source)}
        style={styles.image}
      />
      <View pointerEvents="none" style={[styles.edge, { borderColor: theme.border }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  mark: {
    borderRadius: RADIUS,
    height: SIZE,
    overflow: 'hidden',
    width: SIZE,
  },
  monogram: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  image: {
    height: SIZE,
    width: SIZE,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderRadius: RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
  },
  letter: {
    fontSize: 10,
    lineHeight: 12,
  },
})
