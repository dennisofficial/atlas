import {
  EQualityFindingState,
  EQualityReviewStatus,
  type CodeQualityReviewedBody,
  type PluginViewFold,
  type RecordEvent,
  toCallId,
} from '@dltech/atlas-core'

export const QUALITY_NOTIFIED_VIEW = 'quality.notified'

export type QualityNotifiedState = { readonly notified: boolean }

const recordsIn = (event: RecordEvent): readonly CodeQualityReviewedBody[] => {
  if (event.type === 'code-quality-reviewed') return [event]
  if (event.type === 'tool-result') return event.qualityReviews ?? []
  return []
}

const CALL = toCallId('call-1')

const NOTIFIED_FINDING = {
  id: 'finding-1',
  policyId: 'policy-1',
  scopeId: 'scope-1',
  episode: 1,
  state: EQualityFindingState.Active,
  notified: true,
  lastAfterHash: null,
  policyVersion: '1',
}

const NOTIFIED_REVIEW: CodeQualityReviewedBody = {
  type: 'code-quality-reviewed',
  callId: CALL,
  workspaceNamespace: '/w',
  path: 'a.ts',
  beforeHash: null,
  afterHash: 'h',
  status: EQualityReviewStatus.Completed,
  assessments: [],
  findings: [NOTIFIED_FINDING],
  durationMs: 1,
}

export const qualityNotifiedView: PluginViewFold<QualityNotifiedState> = {
  name: QUALITY_NOTIFIED_VIEW,
  initial: { notified: false },
  probes: [
    [NOTIFIED_REVIEW],
    [
      {
        type: 'tool-result',
        callId: CALL,
        name: 'edit',
        output: 'ok',
        qualityReviews: [NOTIFIED_REVIEW],
      },
    ],
  ],
  fold: (state, event) => {
    if (state.notified) return state
    const notified = recordsIn(event).some((record) =>
      record.findings.some((finding) => finding.notified),
    )
    return notified ? { notified: true } : state
  },
}
