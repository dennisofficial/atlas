import {
  EFontFamily,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet, View } from 'react-native'

import { mcpTaskStopLabelOf, type McpTaskRowView } from './mcp-tasks-model'

const DOT = 8
const ICON_SLOT = 16
const LINE_BOX = 20
const STOP_TARGET = 44
const PRESSED_ALPHA = 0.1

const TaskDot = () => {
  const theme = useTheme()
  return <View style={[styles.dot, { backgroundColor: theme.success }]} />
}

const TaskStop = ({ view, onPress }: { view: McpTaskRowView; onPress: () => void }) => {
  const theme = useTheme()
  const pressedFill = withAlpha({ color: theme.foreground, alpha: PRESSED_ALPHA })
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mcpTaskStopLabelOf(view)}
      {...(view.stop.note === undefined ? {} : { accessibilityHint: view.stop.note })}
      accessibilityState={{ busy: view.stop.busy, disabled: view.stop.busy }}
      disabled={view.stop.busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stop,
        pressed && !view.stop.busy ? { backgroundColor: pressedFill } : null,
      ]}
    >
      <Text size={ETextRole.Xs} tone={view.stop.busy ? ETextTone.Muted : ETextTone.Foreground}>
        {view.stop.label}
      </Text>
    </Pressable>
  )
}

export const McpTaskDetailsRow = ({
  view,
  onStop,
}: {
  view: McpTaskRowView
  onStop: () => void
}) => (
  <View style={styles.row}>
    <View style={styles.iconSlot}>
      <TaskDot />
    </View>
    <View style={styles.text}>
      <View style={styles.line}>
        <Text size={ETextRole.Sm} numberOfLines={1} style={styles.server}>
          {view.server}
        </Text>
        <Text
          size={ETextRole.Sm}
          family={EFontFamily.Mono}
          tone={ETextTone.Muted}
          numberOfLines={1}
          style={styles.tool}
        >
          {view.tool}
        </Text>
      </View>
      {view.statusMessage === undefined && view.stop.note === undefined ? null : (
        <View style={styles.lines}>
          {view.statusMessage === undefined ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {view.statusMessage}
            </Text>
          )}
          {view.stop.note === undefined ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
              {view.stop.note}
            </Text>
          )}
        </View>
      )}
    </View>
    <View style={styles.trailing}>
      {view.elapsed === null ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {view.elapsed}
        </Text>
      )}
      <TaskStop view={view} onPress={onStop} />
    </View>
  </View>
)

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(2.5),
    minHeight: STOP_TARGET,
    paddingVertical: space(1),
  },
  iconSlot: {
    alignItems: 'center',
    height: LINE_BOX,
    justifyContent: 'center',
    width: ICON_SLOT,
  },
  dot: {
    borderRadius: DOT / 2,
    height: DOT,
    width: DOT,
  },
  text: {
    flex: 1,
    gap: space(0.5),
    minWidth: 0,
  },
  line: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: space(1.5),
  },
  server: {
    flexShrink: 1,
    minWidth: 0,
  },
  tool: {
    flexShrink: 100,
    minWidth: 0,
  },
  lines: {
    gap: space(0.5),
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1),
    marginTop: (LINE_BOX - STOP_TARGET) / 2,
  },
  stop: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    justifyContent: 'center',
    minHeight: STOP_TARGET,
    minWidth: STOP_TARGET,
    paddingHorizontal: space(1.5),
  },
})
