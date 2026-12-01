import { useTheme } from '@dltech/atlas-ui-native'
import Svg, { Polyline } from 'react-native-svg'

import { sparklinePointsOf } from './pod-sparkline-model'

export const SPARKLINE_WIDTH = 72
export const SPARKLINE_HEIGHT = 18

export const PodSparkline = ({ percents }: { percents: readonly number[] }) => {
  const theme = useTheme()
  return (
    <Svg width={SPARKLINE_WIDTH} height={SPARKLINE_HEIGHT} accessibilityElementsHidden>
      <Polyline
        points={sparklinePointsOf({
          percents,
          width: SPARKLINE_WIDTH,
          height: SPARKLINE_HEIGHT,
        })}
        fill="none"
        stroke={theme.mutedForeground}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  )
}
