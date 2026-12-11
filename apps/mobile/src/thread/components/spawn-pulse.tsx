import type { ReactNode } from 'react'
import { useEffect } from 'react'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

const PULSE_MIN = 0.45
const PULSE_MS = 900

export const SpawnPulse = ({ active, children }: { active: boolean; children: ReactNode }) => {
  const reduced = useReducedMotion()
  const opacity = useSharedValue(1)

  useEffect(() => {
    if (!active || reduced) {
      opacity.value = 1
      return
    }
    opacity.value = withRepeat(
      withTiming(PULSE_MIN, { duration: PULSE_MS, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    )
  }, [active, reduced, opacity])

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }), [opacity])

  return <Animated.View style={style}>{children}</Animated.View>
}
