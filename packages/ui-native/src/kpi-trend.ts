export const trendPointsOf = ({
  trend,
  width,
  height,
  inset,
}: {
  trend: readonly number[]
  width: number
  height: number
  inset: number
}): string =>
  trend
    .map((reading, index) => {
      const x = (index / Math.max(1, trend.length - 1)) * width
      const y = inset + (1 - reading) * (height - inset * 2)
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`
    })
    .join(' ')
