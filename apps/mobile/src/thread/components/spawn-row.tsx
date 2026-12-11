import { ESpawnDetailTone } from '@dltech/atlas-client/transcript'
import { brandOfProvider } from '@dltech/atlas-ui/brand'
import { space } from '@dltech/atlas-ui/tokens'
import {
  BrandMark,
  ETextRole,
  ETextTone,
  FilesChangedSummary,
  Icon,
  Spinner,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { Circle, CircleCheck, CircleX, ChevronRight } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { SpawnRow } from '../rows'
import { agentOpenerOf } from '../spawn-rows'
import { ESpawnGlyph, spawnRowLayoutOf, spawnRowModelOf } from '../spawn-row-model'
import { useContentWidth } from '../../layout/use-content-width'
import { SpawnPulse } from './spawn-pulse'

const TICK_MS = 1_000
const GLYPH_SIZE = 16

const GlyphView = ({ glyph }: { glyph: ESpawnGlyph }) => {
  const theme = useTheme()
  if (glyph === ESpawnGlyph.Running)
    return <Spinner color={theme.mutedForeground} size={GLYPH_SIZE} />
  if (glyph === ESpawnGlyph.Done)
    return <Icon icon={CircleCheck} color={theme.success} size={GLYPH_SIZE} />
  if (glyph === ESpawnGlyph.Failed)
    return <Icon icon={CircleX} color={theme.destructive} size={GLYPH_SIZE} />
  return <Icon icon={Circle} color={theme.mutedForeground} size={GLYPH_SIZE} />
}

const ModelLabel = ({
  providerId,
  label,
  showLabel,
}: {
  providerId: string
  label: string
  showLabel: boolean
}) => {
  const theme = useTheme()
  const brand = brandOfProvider(providerId)
  return (
    <View style={styles.model}>
      {brand === undefined ? null : (
        <BrandMark brand={brand} size={14} color={theme.mutedForeground} />
      )}
      {showLabel ? (
        <Text
          size={ETextRole.Xs}
          tone={ETextTone.Muted}
          numberOfLines={1}
          style={styles.modelLabel}
        >
          {label}
        </Text>
      ) : null}
    </View>
  )
}

export const SpawnRowView = ({
  row,
  onOpenAgent,
}: {
  row: SpawnRow
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const model = spawnRowModelOf({ item: row, now })
  const layout = spawnRowLayoutOf({ width: useContentWidth() })
  const live = model.glyph === ESpawnGlyph.Running
  const handleOpen = agentOpenerOf({ row, onOpenAgent })

  useEffect(() => {
    if (!live) return undefined
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [live])

  const detail = model.detail
  const detailColor =
    detail?.tone === ESpawnDetailTone.Error
      ? theme.destructive
      : withAlpha({ color: theme.mutedForeground, alpha: 0.7 })

  const body = (
    <View style={styles.body}>
      <View style={styles.line}>
        <View style={styles.glyph}>
          <GlyphView glyph={model.glyph} />
        </View>
        <View style={styles.head}>
          <Text size={ETextRole.Sm} numberOfLines={1} style={styles.title}>
            {model.title}
          </Text>
          {model.model === null ? null : (
            <ModelLabel
              providerId={model.model.providerId}
              label={model.model.label}
              showLabel={layout.modelLabel}
            />
          )}
          {layout.agentType ? (
            <Text
              size={ETextRole.Xs}
              color={withAlpha({ color: theme.mutedForeground, alpha: 0.6 })}
              numberOfLines={1}
              style={styles.agentType}
            >
              {model.agentType}
            </Text>
          ) : null}
        </View>
        <View style={styles.tail}>
          <Text
            size={ETextRole.Xs}
            color={withAlpha({ color: theme.mutedForeground, alpha: 0.7 })}
            numberOfLines={1}
            style={styles.elapsed}
          >
            {model.elapsed}
          </Text>
          {model.files === undefined || !layout.files ? null : (
            <FilesChangedSummary files={model.files} />
          )}
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={GLYPH_SIZE} />
        </View>
      </View>
      {detail === null ? null : (
        <SpawnPulse active={detail.live}>
          <Text size={ETextRole.Xs} color={detailColor} numberOfLines={1} style={styles.detail}>
            {detail.text}
          </Text>
        </SpawnPulse>
      )}
    </View>
  )

  if (handleOpen === undefined) return body
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={model.title}
      onPress={handleOpen}
      style={({ pressed }) => (pressed ? styles.pressed : undefined)}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  body: {
    gap: space(1),
  },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  glyph: {
    alignItems: 'center',
    height: GLYPH_SIZE,
    justifyContent: 'center',
    width: GLYPH_SIZE,
  },
  head: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: space(1.5),
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
    minWidth: 0,
  },
  model: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1),
  },
  modelLabel: {
    flexShrink: 0,
  },
  agentType: {
    flexShrink: 0,
  },
  tail: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1.5),
  },
  elapsed: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
  detail: {
    paddingLeft: space(6),
  },
  pressed: {
    opacity: 0.6,
  },
})
