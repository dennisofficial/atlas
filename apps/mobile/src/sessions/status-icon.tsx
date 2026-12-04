import { ESessionDisplay } from '@dltech/atlas-client/stream'
import { Icon, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import {
  Circle,
  CircleAlert,
  CircleDashed,
  CircleX,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react-native'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

export const Spinning = ({ children }: { children: React.ReactNode }) => {
  const turn = useSharedValue(0)
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 1000, easing: Easing.linear }), -1)
    return () => cancelAnimation(turn)
  }, [turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

export const StatusIcon = ({
  status,
  unread,
}: {
  status: ESessionDisplay | undefined
  unread: boolean
}) => {
  const theme = useTheme()
  const glyph = (icon: LucideIcon, color: string) => <Icon icon={icon} color={color} size={16} />
  const body = (() => {
    if (status === undefined) return null
    if (status === ESessionDisplay.Working) {
      return <Spinning>{glyph(LoaderCircle, theme.primary)}</Spinning>
    }
    if (status === ESessionDisplay.Starting) {
      return <Spinning>{glyph(CircleDashed, theme.mutedForeground)}</Spinning>
    }
    if (status === ESessionDisplay.WaitingForYou) return glyph(CircleAlert, theme.warning)
    if (
      status === ESessionDisplay.Failed ||
      status === ESessionDisplay.StartFailed ||
      status === ESessionDisplay.PodFailed
    ) {
      return glyph(CircleX, theme.destructive)
    }
    if (status === ESessionDisplay.Parked) {
      return glyph(CircleDashed, withAlpha({ color: theme.mutedForeground, alpha: 0.6 }))
    }
    return glyph(Circle, theme.foreground)
  })()
  return (
    <View style={styles.box}>
      {body}
      {unread ? <View style={[styles.dot, { backgroundColor: theme.primary }]} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    height: 16,
    justifyContent: 'center',
    width: 16,
  },
  dot: {
    borderRadius: 3,
    height: 6,
    position: 'absolute',
    width: 6,
  },
})
