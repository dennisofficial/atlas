import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useAnimatedStyle, useReducedMotion } from 'react-native-reanimated'

import type { TDetailsCardFrame } from './details-card-frame'
import { DETAILS_FROM_SCALE } from './details-motion'
import { DetailsSurface } from './details-surface'
import { useDetailsPresence } from './use-details-presence'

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
  const { mounted, progress } = useDetailsPresence(open)
  const motion = useAnimatedStyle(() => {
    if (reduced) return { opacity: progress.value, transformOrigin: 'top right' }
    return {
      opacity: progress.value,
      transformOrigin: 'top right',
      transform: [{ scale: DETAILS_FROM_SCALE + (1 - DETAILS_FROM_SCALE) * progress.value }],
    }
  }, [reduced])
  if (!mounted) return null
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close session details"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <DetailsSurface frame={frame} motion={motion}>
        <ScrollView
          scrollsToTop={false}
          showsVerticalScrollIndicator={false}
          style={[styles.list, { maxHeight: frame.maxHeight }]}
          contentContainerStyle={styles.content}
        >
          {children}
        </ScrollView>
      </DetailsSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  list: {
    flexShrink: 1,
  },
  content: {
    gap: space(5),
    padding: space(4),
  },
})
