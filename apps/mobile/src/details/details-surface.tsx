import { useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import Animated, { type AnimatedStyle } from 'react-native-reanimated'

import type { TDetailsCardFrame } from './details-card-frame'

export const DETAILS_CARD_RADIUS = radius(1.4)

export const DetailsSurface = ({
  frame,
  motion,
  children,
}: {
  frame: TDetailsCardFrame
  motion: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>
  children: ReactNode
}) => {
  const theme = useTheme()
  return (
    <Animated.View style={[styles.shadow, framed(frame), motion]}>
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        {children}
      </View>
    </Animated.View>
  )
}

const framed = (frame: TDetailsCardFrame): ViewStyle => ({
  top: frame.top,
  right: frame.right,
  width: frame.width,
  maxHeight: frame.maxHeight,
})

const styles = StyleSheet.create({
  shadow: {
    borderRadius: DETAILS_CARD_RADIUS,
    elevation: 8,
    position: 'absolute',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
  },
  card: {
    borderRadius: DETAILS_CARD_RADIUS,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 1,
    overflow: 'hidden',
  },
})
