import type { CodeQualityReviewedBody, PluginViewFold, RecordEvent } from '@dltech/atlas-core'

export const QUALITY_NOTIFIED_VIEW = 'quality.notified'

export type QualityNotifiedState = { readonly notified: boolean }

const recordsIn = (event: RecordEvent): readonly CodeQualityReviewedBody[] => {
  if (event.type === 'code-quality-reviewed') return [event]
  if (event.type === 'tool-result') return event.qualityReviews ?? []
  return []
}

export const qualityNotifiedView: PluginViewFold<QualityNotifiedState> = {
  name: QUALITY_NOTIFIED_VIEW,
  version: 1,
  initial: { notified: false },
  fold: (state, event) => {
    if (state.notified) return state
    const notified = recordsIn(event).some((record) =>
      record.findings.some((finding) => finding.notified),
    )
    return notified ? { notified: true } : state
  },
}
