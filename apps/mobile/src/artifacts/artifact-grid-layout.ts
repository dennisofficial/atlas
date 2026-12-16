import { space } from '@dltech/atlas-ui/tokens'

export const ARTIFACT_GRID_GAP = space(3)
export const ARTIFACT_GRID_MAX_COLUMNS = 3
const CARD_MIN_WIDTH = 150

export const artifactColumnCountOf = ({ width }: { width: number }): number => {
  const fits = Math.floor((width + ARTIFACT_GRID_GAP) / (CARD_MIN_WIDTH + ARTIFACT_GRID_GAP))
  return Math.min(Math.max(fits, 1), ARTIFACT_GRID_MAX_COLUMNS)
}

export const artifactCellWidthOf = ({
  width,
  columns,
}: {
  width: number
  columns: number
}): number => Math.max(0, (width - ARTIFACT_GRID_GAP * (columns - 1)) / columns)
