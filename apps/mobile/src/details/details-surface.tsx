import { useTheme } from '@dltech/atlas-ui-native'
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native'
import Animated, { type AnimatedStyle } from 'react-native-reanimated'

import type { TDetailsCardFrame } from './details-card-frame'
import { DETAILS_GLASS_CLOSE_SECONDS, DETAILS_GLASS_OPEN_SECONDS } from './details-motion'

export const DETAILS_CARD_RADIUS = 28

export const detailsGlassAvailable = (): boolean => isLiquidGlassAvailable()

export const DetailsGlassSurface = ({
  shown,
  frame,
  children,
}: {
  shown: boolean
  frame: TDetailsCardFrame
  children: ReactNode
}) => (
  <GlassView
    glassEffectStyle={{
      style: shown ? 'regular' : 'none',
      animate: true,
      animationDuration: shown ? DETAILS_GLASS_OPEN_SECONDS : DETAILS_GLASS_CLOSE_SECONDS,
    }}
    style={[styles.card, framed(frame)]}
  >
    {children}
  </GlassView>
)

export const DetailsPlainSurface = ({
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
    <Animated.View
      style={[
        styles.card,
        framed(frame),
        {
          backgroundColor: theme.card,
          borderColor: theme.border,
          borderWidth: StyleSheet.hairlineWidth,
        },
        motion,
      ]}
    >
      {children}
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
  card: {
    borderRadius: DETAILS_CARD_RADIUS,
    overflow: 'hidden',
    position: 'absolute',
  },
})
