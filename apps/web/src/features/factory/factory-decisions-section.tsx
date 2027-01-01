'use client'

import { decisionsWaitingWordsOf, type FactoryDecisions } from '@dltech/atlas-client/factory'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { DecisionsHeading, FactoryDecisionList } from './factory-decision-list'
import { FactoryPartialNote } from './factory-partial-note'

export function FactoryDecisionsSection({
  decisions,
  labelOf,
  onOpenItem,
}: {
  decisions: FactoryDecisions
  labelOf: (entry: FactoryDecisions['entries'][number]) => string | undefined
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
          <FactoryDecisionList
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
      <FactoryPartialNote words={decisions.partial} />
    </section>
  )
}
