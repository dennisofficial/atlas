import { useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { type AccessibilityActionEvent, StyleSheet } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { moveActionsOf, moveTargetOf } from './move-actions'
import {
  dropIndexOf,
  LIFT_AFTER_MS,
  movedPositionsOf,
  PRESS_SPRING,
  PRESSED_SCALE,
  RELEASE_SPRING,
  REORDER_ROW_HEIGHT,
  SHIFT_SPRING,
} from './reorder-math'

const LIFT_FADE_MS = 160

export interface IReorderDrag {
  positions: SharedValue<Record<string, number>>
  activeId: SharedValue<string | null>
  top: SharedValue<number>
}

export const DragRow = ({
  id,
  label,
  index,
  count,
  drag,
  onLift,
  onCross,
  onDrop,
  children,
}: {
  id: string
  label: string
  index: number
  count: number
  drag: IReorderDrag
  onLift: () => void
  onCross: () => void
  onDrop: (move: { id: string; to: number }) => void
  children: ReactNode
}) => {
  const theme = useTheme()
  const scale = useSharedValue(1)
  const lifted = useSharedValue(0)
  const startIndex = useSharedValue(0)

  const pan = usePanGesture({
    activateAfterLongPress: LIFT_AFTER_MS,
    onBegin: () => {
      'worklet'
      scale.value = withSpring(PRESSED_SCALE, PRESS_SPRING)
    },
    onActivate: () => {
      'worklet'
      const from = drag.positions.value[id] ?? 0
      startIndex.value = from
      drag.top.value = from * REORDER_ROW_HEIGHT
      drag.activeId.value = id
      scale.value = withSpring(1, RELEASE_SPRING)
      lifted.value = withTiming(1, { duration: LIFT_FADE_MS })
      scheduleOnRN(onLift)
    },
    onUpdate: (event) => {
      'worklet'
      if (drag.activeId.value !== id) return
      drag.top.value = startIndex.value * REORDER_ROW_HEIGHT + event.translationY
      const to = dropIndexOf({
        from: startIndex.value,
        translationY: event.translationY,
        rowHeight: REORDER_ROW_HEIGHT,
        count,
      })
      if (drag.positions.value[id] === to) return
      drag.positions.value = movedPositionsOf({ positions: drag.positions.value, id, to })
      scheduleOnRN(onCross)
    },
    onDeactivate: () => {
      'worklet'
      if (drag.activeId.value !== id) return
      const to = drag.positions.value[id] ?? startIndex.value
      drag.top.value = withSpring(to * REORDER_ROW_HEIGHT, SHIFT_SPRING, () => {
        drag.activeId.value = null
      })
      scheduleOnRN(onDrop, { id, to })
    },
    onFinalize: () => {
      'worklet'
      scale.value = withSpring(1, RELEASE_SPRING)
      lifted.value = withTiming(0, { duration: LIFT_FADE_MS })
    },
  })

  const animatedStyle = useAnimatedStyle(() => {
    const active = drag.activeId.value === id
    const slot = (drag.positions.value[id] ?? 0) * REORDER_ROW_HEIGHT
    return {
      zIndex: active ? 1 : 0,
      shadowOpacity: lifted.value * 0.18,
      transform: [
        { translateY: active ? drag.top.value : withSpring(slot, SHIFT_SPRING) },
        { scale: scale.value },
      ],
    }
  })

  const handleAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    const to = moveTargetOf({ index, count, action: nativeEvent.actionName })
    if (to !== undefined) onDrop({ id, to })
  }

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessible
        accessibilityActions={moveActionsOf({ index, count })}
        onAccessibilityAction={handleAccessibilityAction}
        accessibilityLabel={label}
        accessibilityHint="Touch and hold, then drag to move"
        style={[styles.row, { backgroundColor: theme.card }, animatedStyle]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    borderRadius: radius(1.4),
    flexDirection: 'row',
    gap: space(3),
    height: REORDER_ROW_HEIGHT - space(1),
    left: 0,
    paddingHorizontal: space(3),
    position: 'absolute',
    right: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    top: 0,
  },
})
