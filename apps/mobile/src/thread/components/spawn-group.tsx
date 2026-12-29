import { radius, space } from '@dltech/atlas-ui/tokens'
import {
  BrandMark,
  EFontFamily,
  ETextRole,
  ETextTone,
  Icon,
  Spinner,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import {
  ESpawnTone,
  SPAWN_LIST_CAP,
  spawnCapOf,
  spawnToneOf,
} from '@dltech/atlas-client/transcript'
import { ChevronRight, Circle, CircleCheck, CircleX } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { ERowKind, type SpawnGroupRow } from '../rows'
import { useClockNow } from '../clock'
import { type SpawnTile, spawnGroupHeaderLayoutOf, spawnGroupModelOf } from '../spawn-row-model'
import { useContentWidth } from '../../layout/use-content-width'
import { SpawnPulse } from './spawn-pulse'
import { ShellRowView } from './shell-row'
import { SpawnRowView } from './spawn-row'

const TILE_SIZE = 24
const TILE_OVERLAP = -4

const TileFace = ({ tile }: { tile: SpawnTile }) => {
  const theme = useTheme()
  const content =
    tile.brand === undefined ? (
      <Text size={ETextRole.Xs} family={EFontFamily.Mono} color={theme.mutedForeground}>
        {tile.letter}
      </Text>
    ) : (
      <BrandMark brand={tile.brand} size={16} color={theme.foreground} />
    )
  return tile.live ? <SpawnPulse active>{content}</SpawnPulse> : content
}

const SpawnTileView = ({ tile }: { tile: SpawnTile }) => {
  const theme = useTheme()
  return (
    <View style={[styles.tile, { backgroundColor: theme.muted, borderColor: theme.background }]}>
      <TileFace tile={tile} />
    </View>
  )
}

const MoreTile = ({ count }: { count: number }) => {
  const theme = useTheme()
  return (
    <View style={[styles.tile, { backgroundColor: theme.muted, borderColor: theme.background }]}>
      <Text size={ETextRole.Xs} family={EFontFamily.Mono} color={theme.mutedForeground}>
        {`+${count}`}
      </Text>
    </View>
  )
}

const StateMark = ({
  running,
  failed,
  stopped,
}: {
  running: boolean
  failed: boolean
  stopped: boolean
}) => {
  const theme = useTheme()
  if (running) return <Spinner color={theme.mutedForeground} size={14} />
  if (failed) return <Icon icon={CircleX} color={theme.destructive} size={14} />
  if (stopped) return <Icon icon={Circle} color={theme.mutedForeground} size={14} />
  return <Icon icon={CircleCheck} color={theme.success} size={14} />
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
  const [showAll, setShowAll] = useState(false)
  const now = useClockNow(group.running)
  const model = spawnGroupModelOf({ members: group.members, now })
  const layout = spawnGroupHeaderLayoutOf({ width: useContentWidth() })
  const { visible, hidden } = spawnCapOf({
    members: group.members,
    isRunning: (member) =>
      member.kind === ERowKind.Shell
        ? member.tone === 'running'
        : spawnToneOf(member.status) === ESpawnTone.Running,
    shown: SPAWN_LIST_CAP,
  })
  const members = showAll ? group.members : visible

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
          {model.more > 0 ? (
            <View style={styles.overlap}>
              <MoreTile count={model.more} />
            </View>
          ) : null}
        </View>
        <Text size={ETextRole.Sm} numberOfLines={1} style={styles.title}>
          {model.title}
        </Text>
        <StateMark running={model.running} failed={model.failed} stopped={model.stopped} />
        {layout.counts ? (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} style={styles.counts}>
            {model.counts}
          </Text>
        ) : null}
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
          {members.map((member) =>
            member.kind === ERowKind.Shell ? (
              <ShellRowView key={member.id} row={member} />
            ) : (
              <SpawnRowView key={member.id} row={member} onOpenAgent={onOpenAgent} />
            ),
          )}
          {hidden > 0 && !showAll ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowAll(true)}
              style={styles.showAll}
            >
              <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
                {`Show all ${group.members.length}`}
              </Text>
            </Pressable>
          ) : null}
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
    flexShrink: 1,
    minWidth: 0,
  },
  counts: {
    flexShrink: 0,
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
  showAll: {
    paddingLeft: space(6),
  },
})
