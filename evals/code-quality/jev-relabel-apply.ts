import type { JevLabelRow } from './jev-label-row'
import type { JevRelabelChange, JevRelabelPlan } from './jev-relabel'
import { existingReviews, publishTraceReviews } from './jev-publish'
import { messageOf, type PosthogApi } from './posthog-api'

export type JevRelabelApplyOutcome = {
  patched: number
  archived: number
  reviewsCreated: number
  reviewsUpdated: number
  queued: number
  queueRefused: number
  failures: readonly string[]
}

export function relabelBody({
  change,
  relabelledAt,
}: {
  change: JevRelabelChange
  relabelledAt: string
}) {
  return {
    base_version: change.item.version,
    expected_output: change.next,
    metadata: {
      ...change.item.metadata,
      labelled_at: relabelledAt,
      relabelled_from: change.previous,
    },
  }
}

export async function applyJevRelabel({
  api,
  plan,
  scoreDefinitionId,
  reviewQueueId,
  relabelledAt,
}: {
  api: PosthogApi
  plan: JevRelabelPlan
  scoreDefinitionId: string
  reviewQueueId: string
  relabelledAt: string
}): Promise<JevRelabelApplyOutcome> {
  const failures: string[] = []
  const patchedRows: JevLabelRow[] = []
  for (const change of plan.flips) {
    try {
      await api.request({
        method: 'PATCH',
        path: `/dataset_items/${change.item.id}/`,
        body: relabelBody({ change, relabelledAt }),
      })
      patchedRows.push(change.row)
    } catch (fault) {
      failures.push(`dataset item ${change.item.clientItemId}: ${messageOf(fault)}`)
    }
  }
  const reviews = await publishTraceReviews({
    api,
    rows: patchedRows,
    scoreDefinitionId,
    reviewQueueId,
  })
  failures.push(...reviews.failures)

  const archiveRows = plan.archives.map((change) => change.row)
  const reviewed = await existingReviews({ api, rows: archiveRows, scoreDefinitionId })
  const queueable = archiveRows.filter((row) => !reviewed.has(row.source_trace_id))
  const queued = await publishTraceReviews({
    api,
    rows: queueable,
    scoreDefinitionId,
    reviewQueueId,
  })
  failures.push(...queued.failures)

  let archived = 0
  for (const change of plan.archives) {
    try {
      await api.request({
        method: 'POST',
        path: `/dataset_items/${change.item.id}/archive/`,
        body: { base_version: change.item.version },
      })
      archived += 1
    } catch (fault) {
      failures.push(`dataset item ${change.item.clientItemId}: ${messageOf(fault)}`)
    }
  }

  return {
    patched: patchedRows.length,
    archived,
    reviewsCreated: reviews.counts.reviewsCreated,
    reviewsUpdated: reviews.counts.reviewsUpdated,
    queued: queued.counts.queued,
    queueRefused: archiveRows.length - queueable.length,
    failures,
  }
}
