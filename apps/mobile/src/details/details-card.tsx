import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion } from 'react-native-reanimated'

import type { TDetailsCardFrame } from './details-card-frame'
import { DetailsPages } from './details-pages'
import { DetailsGlassSurface, DetailsPlainSurface, detailsGlassAvailable } from './details-surface'
import { useDetailsPresence } from './use-details-presence'

export const DETAILS_FROM_SCALE = 0.94
export const DETAILS_FROM_OFFSET = -8

export const DetailsCard = ({
  open,
  onClose,
  frame,
  children,
}: {
  open: boolean
  onClose: () => void
  frame: TDetailsCardFrame
  children: ReactNode
}) => {
  const reduced = useReducedMotion()
  const { mounted, shown, progress } = useDetailsPresence(open)
  const motion = useAnimatedStyle(() => {
    if (reduced) return { opacity: progress.value, transformOrigin: 'top right' }
    return {
      opacity: progress.value,
      transformOrigin: 'top right',
      transform: [
        { translateY: DETAILS_FROM_OFFSET * (1 - progress.value) },
        { scale: DETAILS_FROM_SCALE + (1 - DETAILS_FROM_SCALE) * progress.value },
      ],
    }
  }, [reduced])
  if (!mounted) return null
  const pages = <DetailsPages root={children} maxHeight={frame.maxHeight} />
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close session details"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      {detailsGlassAvailable() ? (
        <DetailsGlassSurface shown={shown} frame={frame}>
          <Animated.View style={[styles.content, motion]}>{pages}</Animated.View>
        </DetailsGlassSurface>
      ) : (
        <DetailsPlainSurface frame={frame} motion={motion}>
          {pages}
        </DetailsPlainSurface>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  content: {
    flexShrink: 1,
  },
})
