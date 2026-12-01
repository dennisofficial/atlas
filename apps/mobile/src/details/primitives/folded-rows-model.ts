export const VISIBLE_ROWS = 3

export type FoldedRows<T> = {
  visible: readonly T[]
  foldable: boolean
}

export const foldedRowsOf = <T>(args: {
  rows: readonly T[]
  expanded: boolean
  minVisible?: number
}): FoldedRows<T> => {
  const limit = Math.max(VISIBLE_ROWS, args.minVisible ?? 0)
  const foldable = args.rows.length > limit
  return { visible: args.expanded ? args.rows : args.rows.slice(0, limit), foldable }
}

export const foldToggleLabelOf = (args: { expanded: boolean; total: number }): string =>
  args.expanded ? 'Show fewer' : `Show all (${args.total})`
