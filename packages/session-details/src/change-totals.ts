import type { CheckoutChanges } from './change-checkouts'

export type ChangeTotals = { files: number; added: number; removed: number }

export function changeTotalsOf(args: {
  checkouts: readonly CheckoutChanges[] | undefined
  selectedId: string | undefined
}): ChangeTotals | undefined {
  if (args.checkouts === undefined) return undefined
  const shown =
    args.checkouts.find((checkout) => checkout.checkoutId === args.selectedId) ?? args.checkouts[0]
  if (shown === undefined) return undefined
  return shown.files.reduce<ChangeTotals>(
    (totals, file) => ({
      files: totals.files + 1,
      added: totals.added + file.additions,
      removed: totals.removed + file.deletions,
    }),
    { files: 0, added: 0, removed: 0 },
  )
}
