import { describe, expect, test } from 'vitest'

import { EQualityImpact } from '@dltech/atlas-core'

import { EJevLabel } from '../jev-label-answer'
import type { JevLabeller } from '../jev-label-gateway'
import { applyJevRelabel } from '../jev-relabel-apply'
import { planJevRelabel, relabelItems } from '../jev-relabel'
import { readActiveDatasetItems } from '../jev-relabel-items'
import type { PosthogApi, PosthogRequest } from '../posthog-api'

const RUBRIC = '# rubric'

const stateOf = ({ path }: { path: string }): string =>
  JSON.stringify({
    scope: {
      before: null,
      after: `export function run() { return "${path}" }`,
      diff: `+export function run() { return "${path}" }`,
      dependencyContext: ['import { z } from "zod"'],
    },
  })

const itemOf = ({
  clientItemId,
  notify = false,
  archived = false,
}: {
  clientItemId: string
  notify?: boolean
  archived?: boolean
}): Record<string, unknown> => ({
  id: `item-${clientItemId}`,
  client_item_id: clientItemId,
  source_trace_id: `trace-${clientItemId}`,
  source_timestamp: '2026-11-29T05:00:00.000000Z',
  archived,
  input: { state: stateOf({ path: `src/${clientItemId}.ts` }) },
  expected_output: {
    notify,
    impact: notify ? EQualityImpact.Introduced : EQualityImpact.Unchanged,
  },
  metadata: {
    stratum: 'random',
    inclusion_probability: 0.1,
    scope_id: `scope-${clientItemId}`,
    policy_id: 'single-responsibility',
    path: `src/${clientItemId}.ts`,
    labelled_at: '2026-11-28T00:00:00.000Z',
  },
})

const labellerOf =
  ({ label, impact }: { label: EJevLabel; impact: EQualityImpact }): JevLabeller =>
  async () => ({
    label,
    impact,
    mixes: label === EJevLabel.Nudge,
    change_reasons: ['routing'],
    reason: 'one reason to change',
  })

const splitLabeller =
  ({ second }: { second: EJevLabel }): JevLabeller =>
  async ({ model }) => ({
    label: model.startsWith('openai') ? second : EJevLabel.Nudge,
    impact: EQualityImpact.Introduced,
    mixes: true,
    change_reasons: ['routing'],
    reason: 'one reason to change',
  })

const perItemLabeller =
  ({ disagreePath }: { disagreePath: string }): JevLabeller =>
  async ({ model, messages }) => ({
    label:
      messages.user.includes(disagreePath) && !model.startsWith('openai')
        ? EJevLabel.Nudge
        : messages.user.includes(disagreePath)
          ? EJevLabel.NoNudge
          : EJevLabel.Nudge,
    impact: EQualityImpact.Introduced,
    mixes: true,
    change_reasons: ['routing'],
    reason: 'one reason to change',
  })

type FakeState = { rows: Record<string, unknown>[]; reviews: Map<string, string> }

const fakeApi = ({
  rows,
  reviews = new Map<string, string>(),
}: {
  rows: Record<string, unknown>[]
  reviews?: Map<string, string>
}): { api: PosthogApi; state: FakeState; calls: PosthogRequest[] } => {
  const calls: PosthogRequest[] = []
  const state: FakeState = { rows, reviews }
  const pending = new Set<string>()
  const api: PosthogApi = {
    request: async (args) => {
      calls.push(args)
      if (args.method === 'GET' && args.path === '/dataset_items/') {
        const offset = Number(args.query?.offset ?? '0')
        const page = state.rows.slice(offset, offset + 25)
        const next = offset + page.length
        return { results: page, next: next < state.rows.length ? `page-${next}` : null }
      }
      if (args.method === 'GET' && args.path === '/llm_analytics/trace_reviews/') {
        const wanted = (args.query?.trace_id__in ?? '').split(',')
        return {
          results: [...state.reviews]
            .filter(([traceId]) => wanted.includes(traceId))
            .map(([traceId, id]) => ({ trace_id: traceId, id })),
        }
      }
      if (args.method === 'PATCH' && args.path.startsWith('/dataset_items/')) {
        const id = args.path.split('/')[2]
        const row = state.rows.find((candidate) => candidate.id === id)
        if (row !== undefined) Object.assign(row, args.body as Record<string, unknown>)
        return {}
      }
      const body = args.body as { trace_id?: string } | undefined
      if (args.method === 'POST' && args.path === '/llm_analytics/review_queue_items/')
        pending.add(body?.trace_id ?? '')
      return {}
    },
    hogql: async () => [],
    listAll: async ({ path }) =>
      path === '/llm_analytics/review_queue_items/'
        ? [...pending].map((traceId) => ({ trace_id: traceId }))
        : [],
  }
  return { api, state, calls }
}

describe('readActiveDatasetItems', () => {
  test('pages through every row and drops an archived item', async () => {
    const rows = Array.from({ length: 32 }, (_value, index) =>
      itemOf({ clientItemId: `gen-${index}`, archived: index === 31 }),
    )
    const { api, calls } = fakeApi({ rows })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    expect(items).toHaveLength(31)
    expect(items[0]?.clientItemId).toBe('gen-0')
    expect(calls.filter((call) => call.path === '/dataset_items/')).toHaveLength(2)
    expect(calls[1]?.query?.offset).toBe('25')
  })

  test('keeps the stored expectation and the metadata the relabel needs', async () => {
    const { api } = fakeApi({ rows: [itemOf({ clientItemId: 'gen-a', notify: true })] })
    const [item] = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    expect(item?.expected).toEqual({ notify: true, impact: EQualityImpact.Introduced })
    expect(item?.stratum).toBe('random')
    expect(item?.inclusionProbability).toBe(0.1)
    expect(item?.path).toBe('src/gen-a.ts')
  })
})

describe('relabelItems', () => {
  test('labels blind with both models and keeps both answers', async () => {
    const { api } = fakeApi({ rows: [itemOf({ clientItemId: 'gen-a' })] })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    const seen: string[] = []
    const labeller: JevLabeller = async ({ messages }) => {
      seen.push(messages.user)
      return {
        label: EJevLabel.Nudge,
        impact: EQualityImpact.Introduced,
        mixes: true,
        change_reasons: ['routing'],
        reason: 'two jobs',
      }
    }
    const rows = await relabelItems({
      items,
      labeller,
      rubric: RUBRIC,
      models: ['anthropic/claude-opus-5.5', 'openai/gpt-5.5'],
      labelledAt: '2026-12-01T00:00:00.000Z',
    })
    expect(rows).toHaveLength(1)
    expect(seen).toHaveLength(2)
    expect(seen[0]).toContain('src/gen-a.ts')
    expect(seen[0]).not.toContain('expected_output')
    expect(rows[0]?.answers.map((answer) => answer.model)).toEqual([
      'anthropic/claude-opus-5.5',
      'openai/gpt-5.5',
    ])
    expect(rows[0]?.agreed).toBe(true)
  })

  test('keeps a labeller fault on the row instead of throwing it', async () => {
    const { api } = fakeApi({ rows: [itemOf({ clientItemId: 'gen-a' })] })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    const rows = await relabelItems({
      items,
      labeller: async () => {
        throw new Error('the gateway answered 500')
      },
      rubric: RUBRIC,
      models: ['anthropic/claude-opus-5.5'],
      labelledAt: '2026-12-01T00:00:00.000Z',
    })
    expect(rows[0]?.error).toBe('the gateway answered 500')
  })
})

const planOf = async ({
  rows,
  reviews,
  labeller,
}: {
  rows: Record<string, unknown>[]
  reviews?: Map<string, string>
  labeller: JevLabeller
}) => {
  const { api, state, calls } = fakeApi({
    rows,
    ...(reviews === undefined ? {} : { reviews }),
  })
  const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
  const labels = await relabelItems({
    items,
    labeller,
    rubric: RUBRIC,
    models: ['anthropic/claude-opus-5.5', 'openai/gpt-5.5'],
    labelledAt: '2026-12-01T00:00:00.000Z',
  })
  return { api, state, calls, plan: planJevRelabel({ rows: labels, items }) }
}

describe('planJevRelabel', () => {
  test('plans a flip for an agreed item whose label changed', async () => {
    const { plan, calls } = await planOf({
      rows: [itemOf({ clientItemId: 'gen-a' }), itemOf({ clientItemId: 'gen-b' })],
      labeller: labellerOf({ label: EJevLabel.Nudge, impact: EQualityImpact.Introduced }),
    })
    expect(plan.flips.map((change) => change.item.clientItemId)).toEqual(['gen-a', 'gen-b'])
    expect(plan.archives).toHaveLength(0)
    expect(calls.every((call) => call.method === 'GET')).toBe(true)
  })

  test('archives a disagreement and leaves the dataset untouched', async () => {
    const { plan } = await planOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      labeller: splitLabeller({ second: EJevLabel.NoNudge }),
    })
    expect(plan.flips).toHaveLength(0)
    expect(plan.archives.map((change) => change.item.clientItemId)).toEqual(['gen-a'])
  })
})

describe('applyJevRelabel', () => {
  const relabelledAt = '2026-12-01T00:00:00.000Z'

  test('patches the flipped item and its review, then archives the disagreement', async () => {
    const { api, state, calls, plan } = await planOf({
      rows: [itemOf({ clientItemId: 'gen-a' }), itemOf({ clientItemId: 'gen-b' })],
      reviews: new Map([['trace-gen-a', 'review-a']]),
      labeller: perItemLabeller({ disagreePath: 'gen-b' }),
    })
    const outcome = await applyJevRelabel({
      api,
      plan,
      scoreDefinitionId: 'definition-1',
      reviewQueueId: 'queue-1',
      relabelledAt,
    })
    const patches = calls.filter((call) => call.method === 'PATCH')
    expect(patches[0]?.path).toBe('/dataset_items/item-gen-a/')
    expect(patches[0]?.body).toMatchObject({
      expected_output: { notify: true, impact: EQualityImpact.Introduced },
      metadata: { relabelled_from: { notify: false, impact: EQualityImpact.Unchanged } },
    })
    expect(patches[0]?.body).toMatchObject({ metadata: { labelled_at: relabelledAt } })
    expect(patches[1]?.path).toBe('/llm_analytics/trace_reviews/review-a/')
    expect(patches[2]?.path).toBe('/dataset_items/item-gen-b/')
    expect(patches[2]?.body).toEqual({ archived: true })
    expect(state.rows[1]?.archived).toBe(true)
    expect(outcome.queueRefused).toBe(0)
    expect(outcome.queued).toBe(1)
    expect(outcome.failures).toEqual([])
  })

  test('changes nothing on a second apply', async () => {
    const { api, calls, plan } = await planOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      reviews: new Map([['trace-gen-a', 'review-a']]),
      labeller: labellerOf({ label: EJevLabel.Nudge, impact: EQualityImpact.Introduced }),
    })
    await applyJevRelabel({
      api,
      plan,
      scoreDefinitionId: 'definition-1',
      reviewQueueId: 'queue-1',
      relabelledAt,
    })
    const items = await readActiveDatasetItems({ api, datasetId: 'dataset-1' })
    const again = planJevRelabel({ rows: plan.flips.map((change) => change.row), items })
    const wrote = calls.length
    const outcome = await applyJevRelabel({
      api,
      plan: again,
      scoreDefinitionId: 'definition-1',
      reviewQueueId: 'queue-1',
      relabelledAt,
    })
    expect(again.flips).toHaveLength(0)
    expect(outcome).toMatchObject({ patched: 0, archived: 0, reviewsUpdated: 0, queued: 0 })
    expect(calls.slice(wrote).filter((call) => call.method !== 'GET')).toHaveLength(0)
  })

  test('reports a refused queue instead of failing on a trace that holds a review', async () => {
    const { api, plan } = await planOf({
      rows: [itemOf({ clientItemId: 'gen-a' })],
      reviews: new Map([['trace-gen-a', 'review-a']]),
      labeller: perItemLabeller({ disagreePath: 'gen-a' }),
    })
    const outcome = await applyJevRelabel({
      api,
      plan,
      scoreDefinitionId: 'definition-1',
      reviewQueueId: 'queue-1',
      relabelledAt,
    })
    expect(outcome.queueRefused).toBe(1)
    expect(outcome.queued).toBe(0)
    expect(outcome.archived).toBe(1)
    expect(outcome.failures).toEqual([])
  })
})
