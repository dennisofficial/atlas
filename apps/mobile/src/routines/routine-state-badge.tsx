import { ERoutineState } from '@dltech/atlas-client/routines'
import { ETextRole, ETextTone, Text, useIsDark, useTheme } from '@dltech/atlas-ui-native'
import type { SemanticTheme } from '@dltech/atlas-ui/tokens'
import { primitives, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

const STATUS_TONES: Record<ERoutineState, ETextTone> = {
  [ERoutineState.Working]: ETextTone.Primary,
  [ERoutineState.Idle]: ETextTone.Muted,
  [ERoutineState.Skipped]: ETextTone.Warning,
  [ERoutineState.Done]: ETextTone.Muted,
  [ERoutineState.Off]: ETextTone.Muted,
}

const { clay } = primitives.color

export const clayWordColorOf = (dark: boolean): string => (dark ? clay[400] : clay[600])

const dotColorOf = ({ state, theme }: { state: ERoutineState; theme: SemanticTheme }): string => {
  if (state === ERoutineState.Working) return clay[500]
  if (state === ERoutineState.Skipped) return theme.warning
  if (state === ERoutineState.Off || state === ERoutineState.Done) return theme.border
  return theme.mutedForeground
}

export const RoutineStateBadge = ({ state }: { state: ERoutineState }) => {
  const theme = useTheme()
  const dark = useIsDark()
  return (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: dotColorOf({ state, theme }) }]} />
      <Text
        size={ETextRole.Xs}
        tone={STATUS_TONES[state]}
        color={state === ERoutineState.Working ? clayWordColorOf(dark) : undefined}
      >
        {state}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: {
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
