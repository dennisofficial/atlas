type TTrendDrawing = {
  trend: readonly number[]
  width: number
  height: number
  inset: number
  insetX?: number
}

export const trendPlacesOf = ({
  trend,
  width,
  height,
  inset,
  insetX = 0,
}: TTrendDrawing): { x: number; y: number }[] =>
  trend.map((reading, index) => {
    const x = insetX + (index / Math.max(1, trend.length - 1)) * (width - insetX * 2)
    const y = inset + (1 - reading) * (height - inset * 2)
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  })

export const trendPointsOf = (drawing: TTrendDrawing): string =>
  trendPlacesOf(drawing)
    .map(({ x, y }) => `${x},${y}`)
    .join(' ')
