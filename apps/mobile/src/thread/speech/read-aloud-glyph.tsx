import { Icon, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { Volume2 } from 'lucide-react-native'
import { useEffect, useRef } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { useReduceMotion } from '../components/use-reduce-motion'

export enum EReadAloudGlyph {
  Idle = 'idle',
  Loading = 'loading',
  Playing = 'playing',
  Paused = 'paused',
}

const BARS = [0, 1, 2]
const RESTING = 0.4
const GROW_MS = 320
const STAGGER_MS = 120

const Bars = ({ animated }: { animated: boolean }) => {
  const theme = useTheme()
  const values = useRef(BARS.map(() => new Animated.Value(RESTING))).current
  useEffect(() => {
    if (!animated) {
      for (const value of values) value.setValue(RESTING)
      return undefined
    }
    const loops = values.map((value, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * STAGGER_MS),
          Animated.timing(value, {
            toValue: 1,
            duration: GROW_MS,
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: RESTING,
            duration: GROW_MS,
            useNativeDriver: true,
          }),
        ]),
      ),
    )
    for (const loop of loops) loop.start()
    return () => {
      for (const loop of loops) loop.stop()
    }
  }, [animated, values])
  return (
    <View style={styles.bars}>
      {values.map((value, index) => (
        <Animated.View
          key={index}
          style={[
            styles.bar,
            { backgroundColor: theme.mutedForeground, transform: [{ scaleY: value }] },
          ]}
        />
      ))}
    </View>
  )
}

export const ReadAloudGlyph = ({ status }: { status: EReadAloudGlyph }) => {
  const theme = useTheme()
  const reduceMotion = useReduceMotion()
  if (status === EReadAloudGlyph.Loading) return <Spinner color={theme.mutedForeground} />
  if (status === EReadAloudGlyph.Idle)
    return <Icon icon={Volume2} color={theme.mutedForeground} size={16} />
  return <Bars animated={status === EReadAloudGlyph.Playing && !reduceMotion} />
}

const styles = StyleSheet.create({
  bars: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
    height: 16,
    justifyContent: 'center',
  },
  bar: {
    borderRadius: 1,
    height: 16,
    width: 2,
  },
})
