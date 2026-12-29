import { ERoutineState, metaLineOf } from '@dltech/atlas-client/routines'
import { isRoutineFinished, type Routine } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet, View } from 'react-native'

import { RoutineRowMenu } from './routine-row-menu'
import { RoutineStateBadge } from './routine-state-badge'

const DEVICE_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const isResting = (state: ERoutineState): boolean =>
  state === ERoutineState.Off || state === ERoutineState.Done

export const RoutineRow = ({
  routine,
  state,
  now,
  onOpen,
  onEdit,
  onRunNow,
  onToggleEnabled,
  onDelete,
}: {
  routine: Routine
  state: ERoutineState
  now: number
  onOpen: () => void
  onEdit: () => void
  onRunNow: () => void
  onToggleEnabled: () => void
  onDelete: () => void
}) => (
  <RoutineRowMenu
    enabled={routine.enabled}
    finished={isRoutineFinished(routine)}
    onEdit={onEdit}
    onRunNow={onRunNow}
    onToggleEnabled={onToggleEnabled}
    onDelete={onDelete}
  >
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${routine.name}, ${state}`}
      onPress={onOpen}
      style={[styles.row, isResting(state) ? styles.disabled : null]}
    >
      <View style={styles.body}>
        <Text size={ETextRole.Base} numberOfLines={1}>
          {routine.name}
        </Text>
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
          {metaLineOf({ routine, state, now, timeZone: DEVICE_TIME_ZONE })}
        </Text>
      </View>
      <RoutineStateBadge state={state} />
    </Pressable>
  </RoutineRowMenu>
)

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
})
