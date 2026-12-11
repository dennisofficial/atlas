import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  BrandMark,
  EFontFamily,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { ChevronRight } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { SpawnGroupRow } from '../rows'
import { type SpawnTile, spawnGroupModelOf } from '../spawn-row-model'
import { SpawnPulse } from './spawn-pulse'
import { SpawnRowView } from './spawn-row'

const TICK_MS = 1_000
const TILE_SIZE = 24
const TILE_OVERLAP = -4

const SpawnTileView = ({ tile }: { tile: SpawnTile }) => {
  const theme = useTheme()
  const content =
    tile.brand === undefined ? (
      <Text size={ETextRole.Xs} family={EFontFamily.Mono} color={theme.mutedForeground}>
        {tile.letter}
      </Text>
    ) : (
      <BrandMark brand={tile.brand} size={16} color={theme.foreground} />
    )
  return (
    <View style={[styles.tile, { backgroundColor: theme.muted, borderColor: theme.background }]}>
      {tile.live ? <SpawnPulse active>{content}</SpawnPulse> : content}
    </View>
  )
}

export const SpawnGroupView = ({
  group,
  onOpenAgent,
  onToggle,
}: {
  group: SpawnGroupRow
  onOpenAgent?: ((agentId: string) => void) | undefined
  onToggle: () => void
}) => {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const model = spawnGroupModelOf({ items: group.members, now })

  useEffect(() => {
    if (!group.running) return undefined
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [group.running])

  return (
    <View
      style={[
        styles.surface,
        { backgroundColor: withAlpha({ color: theme.foreground, alpha: 0.03 }) },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: group.open }}
        accessibilityLabel={model.title}
        onPress={onToggle}
        style={styles.header}
      >
        <View style={styles.tiles}>
          {model.tiles.map((tile, index) => (
            <View key={tile.key} style={index === 0 ? undefined : styles.overlap}>
              <SpawnTileView tile={tile} />
            </View>
          ))}
        </View>
        <Text size={ETextRole.Sm} numberOfLines={1} style={styles.title}>
          {model.title}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} style={styles.counts}>
          {model.counts}
        </Text>
        <View style={styles.spacer} />
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} style={styles.span}>
          {model.span}
        </Text>
        <View style={{ transform: [{ rotate: group.open ? '90deg' : '0deg' }] }}>
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        </View>
      </Pressable>
      {group.open ? (
        <View style={styles.members}>
          {group.members.map((member) => (
            <SpawnRowView key={member.id} row={member} onOpenAgent={onOpenAgent} />
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  surface: {
    borderRadius: radius(1.2),
    gap: space(1),
    padding: space(1.5),
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1.5),
  },
  tiles: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
  },
  overlap: {
    marginLeft: TILE_OVERLAP,
  },
  tile: {
    alignItems: 'center',
    borderRadius: radius(0.6),
    borderWidth: 2,
    height: TILE_SIZE,
    justifyContent: 'center',
    width: TILE_SIZE,
  },
  title: {
    flexShrink: 0,
  },
  counts: {
    flexShrink: 1,
  },
  spacer: {
    flex: 1,
  },
  span: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
  members: {
    gap: space(2),
  },
})
