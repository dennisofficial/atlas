import { useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { StyleSheet, View } from 'react-native'

import { EServiceDot } from './services-model'

const DOT = 8
const EXITED_ALPHA = 0.4

export const ServiceDot = ({ dot }: { dot: EServiceDot }) => {
  const theme = useTheme()
  const color = {
    [EServiceDot.Running]: theme.success,
    [EServiceDot.Paused]: theme.warning,
    [EServiceDot.Killed]: theme.destructive,
    [EServiceDot.Exited]: withAlpha({ color: theme.mutedForeground, alpha: EXITED_ALPHA }),
  }[dot]
  return <View style={[styles.dot, { backgroundColor: color }]} />
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: DOT / 2,
    height: DOT,
    width: DOT,
  },
})
