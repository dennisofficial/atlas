import type { ArtifactStatus, ArtifactSummary } from '@dltech/atlas-wire/web'
import { artifactCardModelOf } from './artifact-card-model'
import { relativeTime } from '@dltech/atlas-client/settings'
import { ETextRole, ETextTone, Icon, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Image } from 'expo-image'
import { AppWindow } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

const STATUS_TONES: Record<ArtifactStatus, ETextTone> = {
  ready: ETextTone.Primary,
  building: ETextTone.Warning,
  failed: ETextTone.Destructive,
}

const ArtifactPreview = ({ uri, onError }: { uri: string | undefined; onError: () => void }) => {
  const theme = useTheme()
  const surface = { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.05 }) }
  if (uri === undefined) {
    return (
      <View style={[styles.preview, styles.fallback, surface]}>
        <Icon icon={AppWindow} color={theme.mutedForeground} size={24} />
      </View>
    )
  }
  return (
    <View style={[styles.preview, surface]}>
      <Image
        source={{ uri }}
        style={styles.image}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={uri}
        onError={onError}
        accessibilityIgnoresInvertColors
      />
    </View>
  )
}

export const ArtifactCard = ({
  artifact,
  now,
  width,
  onOpen,
}: {
  artifact: ArtifactSummary
  now: number
  width: number
  onOpen: () => void
}) => {
  const [failed, setFailed] = useState<ArtifactSummary>()
  const handleError = () => setFailed(artifact)
  const card = artifactCardModelOf({ artifact, failed })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.label}
      onPress={onOpen}
      accessibilityValue={{ text: card.status }}
      style={({ pressed }) => ({ width, opacity: pressed ? 0.65 : 1 })}
    >
      <ArtifactPreview uri={card.preview} onError={handleError} />
      <View style={styles.body}>
        <Text size={ETextRole.Sm}>{artifact.name}</Text>
        <View style={styles.meta}>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            Updated {relativeTime({ from: artifact.updatedAt, now })}
          </Text>
          {!card.showStatus ? null : (
            <Text size={ETextRole.Xs} tone={STATUS_TONES[artifact.status]}>
              {card.status}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  preview: {
    aspectRatio: 16 / 10,
    borderRadius: radius(1),
    overflow: 'hidden',
    width: '100%',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    height: '100%',
    width: '100%',
  },
  body: {
    gap: space(0.5),
    paddingTop: space(2),
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
  },
})
