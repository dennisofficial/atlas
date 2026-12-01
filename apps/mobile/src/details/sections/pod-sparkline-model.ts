const FULL_PERCENT = 100
const STROKE_INSET = 1

export const sparklinePointsOf = (args: {
  percents: readonly number[]
  width: number
  height: number
}): string => {
  const { percents, width, height } = args
  if (percents.length === 0) return ''
  const filled = percents.length === 1 ? [...percents, ...percents] : percents
  const usable = height - STROKE_INSET * 2
  const lastIndex = filled.length - 1
  return filled
    .map((percent, index) => {
      const x = (index / lastIndex) * width
      const y = STROKE_INSET + usable * (1 - percent / FULL_PERCENT)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}
