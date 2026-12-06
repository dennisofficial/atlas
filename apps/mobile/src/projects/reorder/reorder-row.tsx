import { EFontWeight, ETextRole, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import type { Project } from '@dltech/atlas-wire/web'
import { FolderGit2, GripVertical } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { ProjectPhoto } from '../project-photo'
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

const PHOTO_SIZE = 28
const LIFT_FADE_MS = 160

export interface IReorderDrag {
  positions: SharedValue<Record<string, number>>
  activeId: SharedValue<string | null>
  top: SharedValue<number>
}

export const ReorderRow = ({
  project,
  count,
  drag,
  onLift,
  onCross,
  onDrop,
}: {
  project: Project
  count: number
  drag: IReorderDrag
  onLift: () => void
  onCross: () => void
  onDrop: (move: { from: number; to: number }) => void
}) => {
  const theme = useTheme()
  const id = project.id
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
      scheduleOnRN(onDrop, { from: startIndex.value, to })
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

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessibilityLabel={project.name}
        accessibilityHint="Touch and hold, then drag to move"
        style={[styles.row, { backgroundColor: theme.card }, animatedStyle]}
      >
        {project.photoUrl === null || project.photoUrl === undefined ? (
          <View style={[styles.glyph, { backgroundColor: theme.muted }]}>
            <Icon icon={FolderGit2} color={theme.mutedForeground} size={16} />
          </View>
        ) : (
          <ProjectPhoto uri={project.photoUrl} size={PHOTO_SIZE} cornerRadius={radius(0.8)} />
        )}
        <Text
          size={ETextRole.Base}
          weight={EFontWeight.Medium}
          numberOfLines={1}
          style={styles.name}
        >
          {project.name}
        </Text>
        <Icon icon={GripVertical} color={theme.mutedForeground} size={18} />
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
  glyph: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    height: PHOTO_SIZE,
    justifyContent: 'center',
    width: PHOTO_SIZE,
  },
  name: {
    flex: 1,
  },
})
