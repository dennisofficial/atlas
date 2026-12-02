'use client'

import { changeTotalsOf } from '@dltech/atlas-session-details'

import { useCheckoutChoice } from '../checkouts/checkout-choice-context'

export function ChangeTotalsLabel({ withFiles = false }: { withFiles?: boolean }) {
  const { changes, selectedId } = useCheckoutChoice()
  const totals = changeTotalsOf({
    checkouts: changes.status === 'ready' ? changes.checkouts : undefined,
    selectedId,
  })
  if (totals === undefined || totals.files === 0) return null
  const hasLines = totals.added > 0 || totals.removed > 0
  if (!hasLines && !withFiles) return null
  return (
    <span
      data-change-totals
      className="inline-flex items-baseline gap-2 font-mono text-xs tabular-nums"
    >
      {totals.added > 0 ? <span className="text-diff-add-foreground">+{totals.added}</span> : null}
      {totals.removed > 0 ? (
        <span className="text-diff-remove-foreground">−{totals.removed}</span>
      ) : null}
      {withFiles ? (
        <span className="text-muted-foreground">
          {totals.files} {totals.files === 1 ? 'file' : 'files'}
        </span>
      ) : null}
    </span>
  )
}
