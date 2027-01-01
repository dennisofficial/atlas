import Svg, { Circle, Polyline } from 'react-native-svg'

import { trendPlacesOf, trendPointsOf } from './kpi-trend'

const TREND_INSET = 2
const LAST_POINT_RADIUS = 2.5

export const KpiTrendLine = ({
  trend,
  width,
  height,
  color,
  marksLast = false,
}: {
  trend: readonly number[]
  width: number
  height: number
  color: string
  marksLast?: boolean
}) => {
  if (trend.length < 2) return null
  const inset = marksLast ? LAST_POINT_RADIUS : TREND_INSET
  const drawing = { trend, width, height, inset, insetX: marksLast ? LAST_POINT_RADIUS : 0 }
  const last = marksLast ? trendPlacesOf(drawing).at(-1) : undefined
  return (
    <Svg width={width} height={height} accessibilityElementsHidden>
      <Polyline
        points={trendPointsOf(drawing)}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {last === undefined ? null : (
        <Circle cx={last.x} cy={last.y} r={LAST_POINT_RADIUS} fill={color} />
      )}
    </Svg>
  )
}
