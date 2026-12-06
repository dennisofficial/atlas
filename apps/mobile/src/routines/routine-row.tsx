import { ERoutineState, metaLineOf } from '@dltech/atlas-client/routines'
import type { Routine } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Text, useIsDark, useTheme } from '@dltech/atlas-ui-native'
import type { SemanticTheme } from '@dltech/atlas-ui/tokens'
import { primitives, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { RoutineRowMenu } from './routine-row-menu'

const STATUS_TONES: Record<ERoutineState, ETextTone> = {
  [ERoutineState.Working]: ETextTone.Primary,
  [ERoutineState.Idle]: ETextTone.Muted,
  [ERoutineState.Skipped]: ETextTone.Warning,
  [ERoutineState.Off]: ETextTone.Muted,
}

const { clay } = primitives.color

const workingWordColorOf = ({ state, dark }: { state: ERoutineState; dark: boolean }) => {
  if (state !== ERoutineState.Working) return undefined
  return dark ? clay[400] : clay[600]
}

const dotColorOf = ({ state, theme }: { state: ERoutineState; theme: SemanticTheme }): string => {
  if (state === ERoutineState.Working) return clay[500]
  if (state === ERoutineState.Skipped) return theme.warning
  if (state === ERoutineState.Off) return theme.border
  return theme.mutedForeground
}

const DEVICE_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

export const RoutineRow = ({
  routine,
  state,
  now,
  onRunNow,
  onToggleEnabled,
}: {
  routine: Routine
  state: ERoutineState
  now: number
  onRunNow: () => void
  onToggleEnabled: () => void
}) => {
  const theme = useTheme()
  const dark = useIsDark()
  return (
    <RoutineRowMenu enabled={routine.enabled} onRunNow={onRunNow} onToggleEnabled={onToggleEnabled}>
      <View
        accessibilityLabel={`${routine.name}, ${state}`}
        style={[styles.row, routine.enabled ? null : styles.disabled]}
      >
        <View style={styles.body}>
          <Text size={ETextRole.Base} numberOfLines={1}>
            {routine.name}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {metaLineOf({ routine, state, now, timeZone: DEVICE_TIME_ZONE })}
          </Text>
        </View>
        <View style={styles.trailing}>
          <View style={[styles.dot, { backgroundColor: dotColorOf({ state, theme }) }]} />
          <Text
            size={ETextRole.Xs}
            tone={STATUS_TONES[state]}
            color={workingWordColorOf({ state, dark })}
          >
            {state}
          </Text>
        </View>
      </View>
    </RoutineRowMenu>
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
  disabled: {
    opacity: 0.7,
  },
  body: {
    flexShrink: 1,
    gap: space(0.5),
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1.5),
  },
  dot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
})
