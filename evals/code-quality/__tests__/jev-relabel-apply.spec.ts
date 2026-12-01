import { describe, expect, test } from 'vitest'

import { EQualityImpact } from '@dltech/atlas-core'

import { EJevLabel } from '../jev-label-answer'
import { applyJevRelabel } from '../jev-relabel-apply'
import { planJevRelabel, relabelItems } from '../jev-relabel'
import { readActiveDatasetItems } from '../jev-relabel-items'
import type { JevRelabelPlan } from '../jev-relabel'
import type { PosthogApi } from '../posthog-api'
import { answerOf, AT, fakeApi, itemOf, MODELS, pairLabeller, RUBRIC } from './jev-relabel-fixtures'

const applyOf = ({ api, plan }: { api: PosthogApi; plan: JevRelabelPlan }) =>
  applyJevRelabel({
    api,
    plan,
    scoreDefinitionId: 'definition-1',
    reviewQueueId: 'queue-1',
    relabelledAt: AT,
  })

const flipFixture = async () => {
  const { api, calls } = fakeApi({
    rows: [itemOf({ clientItemId: 'gen-a' }), itemOf({ clientItemId: 'gen-b' })],
    reviews: new Map([['trace-gen-a', 'review-a']]),
  })
  const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
  const labels = await relabelItems({
    items,
    labeller: pairLabeller({ second: EJevLabel.NoNudge, only: 'gen-b' }),
    rubric: RUBRIC,
    models: MODELS,
    labelledAt: AT,
  })
  return { api, calls, labels, plan: planJevRelabel({ rows: labels, items }) }
}

describe('applyJevRelabel', () => {
  test('patches the flipped item and its review, then archives the disagreement', async () => {
    const { api, calls, plan } = await flipFixture()
    const outcome = await applyOf({ api, plan })
    const patches = calls.filter((call) => call.method === 'PATCH')
    expect(patches[0]?.path).toBe('/dataset_items/item-gen-a/')
    expect(patches[0]?.body).toMatchObject({
      base_version: 1,
      expected_output: { notify: true, impact: EQualityImpact.Introduced },
      metadata: {
        labelled_at: AT,
        relabelled_from: { notify: false, impact: EQualityImpact.Unchanged },
      },
    })
    expect(patches[1]?.path).toBe('/llm_analytics/trace_reviews/review-a/')
    expect(calls.find((call) => call.path === '/dataset_items/item-gen-b/archive/')).toMatchObject({
      method: 'POST',
      body: { base_version: 1 },
    })
    expect(outcome).toMatchObject({
      patched: 1,
      archived: 1,
      reviewsUpdated: 1,
      queued: 1,
      queueRefused: 0,
      failures: [],
    })
  })

  test('changes nothing on a second apply', async () => {
    const { api, calls, labels, plan } = await flipFixture()
    await applyOf({ api, plan })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    const again = planJevRelabel({ rows: labels, items })
    const wrote = calls.length
    const outcome = await applyOf({ api, plan: again })
    expect(again.flips).toHaveLength(0)
    expect(again.archives).toHaveLength(0)
    expect(outcome).toMatchObject({ patched: 0, archived: 0, reviewsUpdated: 0, queued: 0 })
    expect(calls.slice(wrote).filter((call) => call.method !== 'GET')).toHaveLength(0)
  })

  test('reports a refused queue instead of failing on a trace that holds a review', async () => {
    const { api, calls } = fakeApi({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      reviews: new Map([['trace-gen-a', 'review-a']]),
    })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    const labels = await relabelItems({
      items,
      labeller: async () => answerOf({ label: EJevLabel.Unsure }),
      rubric: RUBRIC,
      models: MODELS,
      labelledAt: AT,
    })
    const outcome = await applyOf({ api, plan: planJevRelabel({ rows: labels, items }) })
    expect(outcome).toMatchObject({ queueRefused: 1, queued: 0, archived: 1, failures: [] })
    expect(calls.some((call) => call.path === '/llm_analytics/review_queue_items/')).toBe(false)
  })
})
