import { describe, expect, test } from 'vitest'

import { EQualityImpact } from '@dltech/atlas-core'

import { EJevLabel } from '../jev-label-answer'
import type { JevLabeller } from '../jev-label-gateway'
import { planJevRelabel, relabelItems } from '../jev-relabel'
import { readActiveDatasetItems } from '../jev-relabel-items'
import {
  answerOf,
  AT,
  fakeApi,
  itemOf,
  labellerOf,
  MODELS,
  pairLabeller,
  RUBRIC,
} from './jev-relabel-fixtures'

const relabelOf = async ({
  rows,
  labeller,
}: {
  rows: Record<string, unknown>[]
  labeller: JevLabeller
}) => {
  const { api, calls } = fakeApi({ rows })
  const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
  const labels = await relabelItems({
    items,
    labeller,
    rubric: RUBRIC,
    models: MODELS,
    labelledAt: AT,
  })
  return { items, labels, calls, plan: planJevRelabel({ rows: labels, items }) }
}

describe('readActiveDatasetItems', () => {
  test('pages through every row and drops an archived item', async () => {
    const rows = Array.from({ length: 32 }, (_value, index) =>
      itemOf({ clientItemId: `gen-${index}`, notify: index === 0, archived: index === 31 }),
    )
    const { api, calls } = fakeApi({ rows })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    expect(items).toHaveLength(31)
    expect(items[0]).toMatchObject({
      expected: { notify: true, impact: EQualityImpact.Introduced },
      stratum: 'random',
      inclusionProbability: 0.1,
      path: 'src/gen-0.ts',
    })
    expect(calls.map((call) => call.query?.offset)).toEqual(['0', '25'])
  })
})

describe('relabelItems', () => {
  test('labels blind with both models and keeps both answers', async () => {
    const seen: string[] = []
    const { labels } = await relabelOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      labeller: async ({ messages }) => {
        seen.push(messages.user)
        return answerOf({ label: EJevLabel.Nudge })
      },
    })
    expect(seen).toHaveLength(2)
    expect(seen[0]).toContain('src/gen-a.ts')
    expect(seen[0]).not.toContain('expected_output')
    expect(labels[0]?.agreed).toBe(true)
    expect(labels[0]?.answers.map((answer) => answer.model)).toEqual(MODELS)
  })

  test('keeps a labeller fault on the row instead of throwing it', async () => {
    const { labels } = await relabelOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      labeller: async () => {
        throw new Error('the gateway answered 500')
      },
    })
    expect(labels[0]?.error).toBe('the gateway answered 500')
  })
})

describe('planJevRelabel', () => {
  test('plans a flip for an agreed item whose label changed, and writes nothing', async () => {
    const { plan, calls } = await relabelOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      labeller: labellerOf({ label: EJevLabel.Nudge, impact: EQualityImpact.Introduced }),
    })
    expect(plan.flips.map((change) => change.item.clientItemId)).toEqual(['gen-a'])
    expect(plan.flips[0]?.previous).toEqual({ notify: false, impact: EQualityImpact.Unchanged })
    expect(plan.archives).toHaveLength(0)
    expect(calls.every((call) => call.method === 'GET')).toBe(true)
  })

  test('archives a disagreement instead of planning a label', async () => {
    const { plan } = await relabelOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      labeller: pairLabeller({ second: EJevLabel.NoNudge }),
    })
    expect(plan.flips).toHaveLength(0)
    expect(plan.archives.map((change) => change.item.clientItemId)).toEqual(['gen-a'])
  })
})
