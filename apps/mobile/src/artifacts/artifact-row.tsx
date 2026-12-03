import type { ArtifactStatus, ArtifactSummary } from '@dltech/atlas-wire/web'
import { artifactHostOf, artifactStatusLabelOf } from '@dltech/atlas-client/artifacts'
import { relativeTime } from '@dltech/atlas-client/settings'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

const STATUS_TONES: Record<ArtifactStatus, ETextTone> = {
  ready: ETextTone.Primary,
  building: ETextTone.Warning,
  failed: ETextTone.Destructive,
}

export const ArtifactRow = ({
  artifact,
  now,
  onOpen,
}: {
  artifact: ArtifactSummary
  now: number
  onOpen: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${artifact.name}`}
      onPress={onOpen}
    >
      <View style={styles.row}>
        <View style={styles.body}>
          <Text size={ETextRole.Base} numberOfLines={1}>
            {artifact.name}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {artifactHostOf(artifact.url)}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            Updated {relativeTime({ from: artifact.updatedAt, now })}
          </Text>
        </View>
        <View style={styles.trailing}>
          <Text size={ETextRole.Xs} tone={STATUS_TONES[artifact.status]}>
            {artifactStatusLabelOf(artifact.status)}
          </Text>
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    justifyContent: 'space-between',
    minHeight: 64,
    paddingHorizontal: space(4),
    paddingVertical: space(3),
  },
  body: {
    flexShrink: 1,
    gap: space(0.5),
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(2),
  },
})
