import { useEffect, useState } from 'react'
import {
  cancelAnimation,
  Easing,
  type SharedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { DETAILS_CLOSE_MS, DETAILS_OPEN_SPRING } from './details-motion'

export type TDetailsPresence = {
  mounted: boolean
  progress: SharedValue<number>
}

export const useDetailsPresence = (open: boolean): TDetailsPresence => {
  const [mounted, setMounted] = useState(false)
  const progress = useSharedValue(0)

  useEffect(() => {
    if (open) {
      setMounted(true)
      progress.value = withSpring(1, DETAILS_OPEN_SPRING)
      return () => cancelAnimation(progress)
    }
    progress.value = withTiming(
      0,
      { duration: DETAILS_CLOSE_MS, easing: Easing.out(Easing.quad) },
      (finished) => {
        if (finished) scheduleOnRN(setMounted, false)
      },
    )
    return () => cancelAnimation(progress)
  }, [open, progress])

  return { mounted, progress }
}
