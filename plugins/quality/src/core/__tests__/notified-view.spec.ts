import { foldedViewOf, listedByContext, viewLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  QUALITY_NOTIFIED_VIEW,
  qualityNotifiedView,
  type QualityNotifiedState,
} from '../notified-view'

const review = (notified: boolean) => ({
  type: 'code-quality-reviewed',
  findings: [{ id: 'f1', notified }],
})

const result = (notified: boolean) => ({
  type: 'tool-result',
  callId: 'c1',
  name: 'edit',
  qualityReviews: [{ findings: [{ id: 'f2', notified }] }],
})

const unnotified = [
  review(false),
  result(false),
  { type: 'tool-result', callId: 'c2', name: 'bash' },
]

const oracleOf = (events: ReturnType<typeof listedByContext>): boolean =>
  events.some((event) => {
    if (event.type === 'code-quality-reviewed') return event.findings.some((f) => f.notified)
    if (event.type === 'tool-result') {
      return (event.qualityReviews ?? []).some((r) => r.findings.some((f) => f.notified))
    }
    return false
  })

describe('the quality notified view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`knows whether any listed record carries a notified finding, seed ${seed}`, () => {
      const pool = seed % 2 === 0 ? [...unnotified, review(true), result(true)] : unnotified
      const log = viewLogOf({ seed, length: 80, pool, edits: seed > 2 })
      const state = foldedViewOf<QualityNotifiedState>({
        views: [qualityNotifiedView],
        log,
        name: QUALITY_NOTIFIED_VIEW,
      })
      expect(state.notified).toBe(oracleOf(listedByContext(log)))
    })
  }
})
