'use client'

import { decisionsWaitingWordsOf } from '@dltech/atlas-client/factory'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { DecisionList, DecisionsHeading } from './decision-list'
import { PartialNote } from './partial-note'

export function DecisionsSection({
  decisions,
  labelOf,
  onOpenItem,
}: {
  decisions: {
    entries: readonly BacklogItemSummary[]
    total: number
    partial: string | null
  }
  labelOf: (entry: BacklogItemSummary) => string | undefined
  onOpenItem: (item: BacklogItemSummary) => void
}) {
  if (decisions.total === 0 && decisions.partial === null) return null
  return (
    <section aria-label="Decisions" className="flex flex-col gap-3">
      {decisions.total === 0 ? null : (
        <>
          <DecisionsHeading
            count={decisions.total}
            title={decisionsWaitingWordsOf(decisions.total)}
          />
          <DecisionList
            startsOpen
            onOpenItem={onOpenItem}
            entries={decisions.entries.map((entry) => ({
              item: entry,
              eyebrow: undefined,
              label: labelOf(entry),
            }))}
          />
        </>
      )}
      <PartialNote words={decisions.partial} />
    </section>
  )
}
