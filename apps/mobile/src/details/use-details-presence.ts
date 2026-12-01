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

export const DETAILS_OPEN_SPRING = { damping: 20, stiffness: 220 }
export const DETAILS_CLOSE_MS = 200

export type TDetailsPresence = {
  mounted: boolean
  shown: boolean
  progress: SharedValue<number>
}

export const useDetailsPresence = (open: boolean): TDetailsPresence => {
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)
  const progress = useSharedValue(0)

  useEffect(() => {
    if (open) {
      setMounted(true)
      progress.value = withSpring(1, DETAILS_OPEN_SPRING)
      return () => cancelAnimation(progress)
    }
    setShown(false)
    progress.value = withTiming(
      0,
      { duration: DETAILS_CLOSE_MS, easing: Easing.out(Easing.quad) },
      (finished) => {
        if (finished) scheduleOnRN(setMounted, false)
      },
    )
    return () => cancelAnimation(progress)
  }, [open, progress])

  useEffect(() => {
    if (!open || !mounted) return undefined
    const frame = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(frame)
  }, [open, mounted])

  return { mounted, shown, progress }
}
