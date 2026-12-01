import { EQualityImpact } from '@dltech/atlas-core'

import { EJevLabel, type JevLabelAnswer } from '../jev-label-answer'
import type { JevLabeller } from '../jev-label-gateway'
import type { PosthogApi, PosthogRequest } from '../posthog-api'

export const RUBRIC = '# rubric'
export const MODELS = ['anthropic/claude-opus-5.5', 'openai/gpt-5.5']
export const AT = '2026-12-01T00:00:00.000Z'

const stateOf = ({ path }: { path: string }): string =>
  JSON.stringify({
    scope: {
      before: null,
      after: `export function run() { return "${path}" }`,
      diff: `+export function run() { return "${path}" }`,
      dependencyContext: ['import { z } from "zod"'],
    },
  })

export const itemOf = ({
  clientItemId,
  notify = false,
  archived = false,
}: {
  clientItemId: string
  notify?: boolean
  archived?: boolean
}): Record<string, unknown> => ({
  id: `item-${clientItemId}`,
  version: 1,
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

export const answerOf = ({
  label,
  impact = EQualityImpact.Introduced,
}: {
  label: EJevLabel
  impact?: EQualityImpact
}): JevLabelAnswer => ({
  label,
  impact,
  mixes: false,
  change_reasons: ['routing'],
  reason: 'one reason to change',
})

export const labellerOf =
  ({ label, impact }: { label: EJevLabel; impact: EQualityImpact }): JevLabeller =>
  async () =>
    answerOf({ label, impact })

export const pairLabeller =
  ({ second, only }: { second: EJevLabel; only?: string }): JevLabeller =>
  async ({ model, messages }) =>
    answerOf({
      label:
        model.startsWith('openai') && (only === undefined || messages.user.includes(only))
          ? second
          : EJevLabel.Nudge,
    })

export const fakeApi = ({
  rows,
  reviews = new Map<string, string>(),
}: {
  rows: Record<string, unknown>[]
  reviews?: Map<string, string>
}): { api: PosthogApi; rows: Record<string, unknown>[]; calls: PosthogRequest[] } => {
  const calls: PosthogRequest[] = []
  const pending = new Set<string>()
  const api: PosthogApi = {
    request: async (args) => {
      calls.push(args)
      if (args.method === 'GET' && args.path === '/dataset_items/') {
        const offset = Number(args.query?.offset ?? '0')
        const page = rows.slice(offset, offset + 25)
        const next = offset + page.length
        return { results: page, next: next < rows.length ? `page-${next}` : null }
      }
      if (args.method === 'GET' && args.path === '/llm_analytics/trace_reviews/') {
        const wanted = (args.query?.trace_id__in ?? '').split(',')
        return {
          results: [...reviews]
            .filter(([traceId]) => wanted.includes(traceId))
            .map(([traceId, id]) => ({ trace_id: traceId, id })),
        }
      }
      if (args.path.startsWith('/dataset_items/') && args.method !== 'GET') {
        const [, , id, action] = args.path.split('/')
        const row = rows.find((candidate) => candidate.id === id)
        const { base_version: baseVersion, ...fields } = args.body as Record<string, unknown>
        if (row === undefined) throw new Error(`posthog 404 on ${args.path}`)
        if (baseVersion !== row.version)
          throw new Error(`posthog 400 on ${args.path}: base_version`)
        if (args.method === 'POST' && action === 'archive') row.archived = true
        if (args.method === 'PATCH' && action === '') Object.assign(row, fields)
        row.version = Number(row.version) + 1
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
  return { api, rows, calls }
}
