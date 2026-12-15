import { useTheme } from '@dltech/atlas-ui-native'
import { ETextRole, ETextTone, Icon, Spinner, Text, withAlpha } from '@dltech/atlas-ui-native'
import { CircleCheck, CircleX, Terminal } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

import type { ShellRow } from '../rows'
import { useClockNow } from '../clock'
import { useContentWidth } from '../../layout/use-content-width'

const GLYPH_SIZE = 16

const shellElapsedOf = (row: ShellRow, now: number): string => {
  const start = row.at === undefined ? Number.NaN : Date.parse(row.at)
  if (Number.isNaN(start)) return '0s'
  const end = row.tone === 'running' ? now : Date.parse(row.endedAt ?? '')
  const ms = Number.isNaN(end) ? 0 : Math.max(0, end - start)
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export const ShellRowView = ({ row }: { row: ShellRow }) => {
  const theme = useTheme()
  useContentWidth()
  const now = useClockNow(row.tone === 'running')
  return (
    <View style={styles.line}>
      <View style={styles.glyph}>
        {row.tone === 'running' ? (
          <Spinner color={theme.mutedForeground} size={GLYPH_SIZE} />
        ) : row.tone === 'failed' ? (
          <Icon icon={CircleX} color={theme.destructive} size={GLYPH_SIZE} />
        ) : (
          <Icon icon={CircleCheck} color={theme.success} size={GLYPH_SIZE} />
        )}
      </View>
      <View style={styles.head}>
        <Text size={ETextRole.Sm} numberOfLines={1} style={styles.title}>
          {row.command}
        </Text>
        <View style={styles.terminal}>
          <Icon icon={Terminal} color={theme.mutedForeground} size={14} />
        </View>
        {row.description === undefined ? null : (
          <Text
            size={ETextRole.Xs}
            color={withAlpha({ color: theme.mutedForeground, alpha: 0.7 })}
            numberOfLines={1}
          >
            {row.description}
          </Text>
        )}
      </View>
      <View style={styles.tail}>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} style={styles.elapsed}>
          {shellElapsedOf(row, now)}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  glyph: {
    alignItems: 'center',
    flexShrink: 0,
    justifyContent: 'center',
    width: GLYPH_SIZE,
  },
  head: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minWidth: 0,
  },
  title: {
    flexShrink: 1,
    minWidth: 0,
  },
  tail: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
  },
  terminal: {
    alignItems: 'center',
    flexShrink: 0,
    justifyContent: 'center',
  },
  elapsed: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
})
