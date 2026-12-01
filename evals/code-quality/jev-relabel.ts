import { EJevLabel } from './jev-label-answer'
import { JEV_LABEL_CONCURRENCY, runWithConcurrency } from './jev-label'
import type { JevLabeller } from './jev-label-gateway'
import { labelSample, rowOf, type JevLabelRow } from './jev-label-row'
import type { JevLabelStratumSample } from './jev-label-sample'
import { type JevRelabelExpected, type JevRelabelStoredItem } from './jev-relabel-items'
import { messageOf } from './posthog-api'

export const JEV_RELABEL_VERDICT = 'unknown'

export function sampleOfStoredItem({
  item,
}: {
  item: JevRelabelStoredItem
}): JevLabelStratumSample {
  return {
    row: {
      generationId: item.clientItemId,
      traceId: item.traceId,
      scopeId: item.scopeId,
      policyId: item.policyId,
      path: item.path,
      verdict: JEV_RELABEL_VERDICT,
      impact: null,
      timestamp: item.timestamp,
    },
    stratum: item.stratum,
    inclusionProbability: item.inclusionProbability,
  }
}

export async function relabelItems({
  items,
  labeller,
  rubric,
  models,
  labelledAt,
  concurrency = JEV_LABEL_CONCURRENCY,
}: {
  items: readonly JevRelabelStoredItem[]
  labeller: JevLabeller
  rubric: string
  models: readonly string[]
  labelledAt: string
  concurrency?: number
}): Promise<readonly JevLabelRow[]> {
  return runWithConcurrency({
    values: items,
    limit: concurrency,
    run: async (item) => {
      const sample = sampleOfStoredItem({ item })
      try {
        const answers = await labelSample({ sample, state: item.state, models, rubric, labeller })
        return rowOf({ sample, answers, models, labelledAt, error: null })
      } catch (fault) {
        return rowOf({ sample, answers: [], models, labelledAt, error: messageOf(fault) })
      }
    },
  })
}

export type JevRelabelChange = {
  row: JevLabelRow
  item: JevRelabelStoredItem
  previous: JevRelabelExpected
  next: JevRelabelExpected
}

export type JevRelabelPlan = {
  flips: readonly JevRelabelChange[]
  archives: readonly JevRelabelChange[]
  unchanged: number
  errors: number
  unlabelled: number
}

export const expectedOfRow = ({ row }: { row: JevLabelRow }): JevRelabelExpected => ({
  notify: row.label === EJevLabel.Nudge,
  impact: row.impact,
})

const sameExpected = ({
  left,
  right,
}: {
  left: JevRelabelExpected
  right: JevRelabelExpected
}): boolean => left.notify === right.notify && left.impact === right.impact

export function planJevRelabel({
  rows,
  items,
}: {
  rows: readonly JevLabelRow[]
  items: readonly JevRelabelStoredItem[]
}): JevRelabelPlan {
  const rowByItem = new Map(rows.map((row) => [row.client_item_id, row]))
  const flips: JevRelabelChange[] = []
  const archives: JevRelabelChange[] = []
  let unchanged = 0
  let errors = 0
  let unlabelled = 0
  for (const item of items) {
    const row = rowByItem.get(item.clientItemId)
    if (row === undefined) {
      unlabelled += 1
      continue
    }
    if (row.error !== null) {
      errors += 1
      continue
    }
    const next = expectedOfRow({ row })
    if (!row.agreed) {
      archives.push({ row, item, previous: item.expected, next })
      continue
    }
    if (sameExpected({ left: item.expected, right: next })) {
      unchanged += 1
      continue
    }
    flips.push({ row, item, previous: item.expected, next })
  }
  return { flips, archives, unchanged, errors, unlabelled }
}

const countOfLabel = ({
  rows,
  label,
}: {
  rows: readonly JevLabelRow[]
  label: EJevLabel
}): number => rows.filter((row) => row.label === label).length

export function formatJevRelabelReport({
  plan,
  rows,
  items,
}: {
  plan: JevRelabelPlan
  rows: readonly JevLabelRow[]
  items: readonly JevRelabelStoredItem[]
}): string {
  const itemIds = new Set(items.map((item) => item.clientItemId))
  const labelled = rows.filter((row) => itemIds.has(row.client_item_id))
  const oldNudges = items.filter((item) => item.expected.notify).length
  return [
    `items: ${items.length} active, ${items.length - plan.unlabelled} labelled, ${plan.errors} errors`,
    `old: ${oldNudges} nudge, ${items.length - oldNudges} no_nudge`,
    `new: ${countOfLabel({ rows: labelled, label: EJevLabel.Nudge })} nudge, ${countOfLabel({ rows: labelled, label: EJevLabel.NoNudge })} no_nudge, ${countOfLabel({ rows: labelled, label: EJevLabel.Unsure })} unsure`,
    `flips: ${plan.flips.length}, disagreements: ${plan.archives.length}, unchanged: ${plan.unchanged}`,
  ].join('\n')
}

export function formatJevRelabelChanges({
  changes,
  limit = 20,
}: {
  changes: readonly JevRelabelChange[]
  limit?: number
}): readonly string[] {
  return changes
    .slice(0, limit)
    .map(
      (change) =>
        `${change.item.clientItemId} ${change.item.path ?? 'unknown path'}: ${change.previous.notify ? 'nudge' : 'no_nudge'}/${change.previous.impact} -> ${change.next.notify ? 'nudge' : 'no_nudge'}/${change.next.impact}`,
    )
}
