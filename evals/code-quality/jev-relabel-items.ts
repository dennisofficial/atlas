import { z } from 'zod'

import { EQualityImpact } from '@dltech/atlas-core'

import { stratumOf, type EJevLabelStratum } from './jev-label-sample'
import type { PosthogApi } from './posthog-api'

export const JEV_RELABEL_PAGE_SIZE = 25

export type JevRelabelExpected = { notify: boolean; impact: EQualityImpact }

export type JevRelabelStoredItem = {
  id: string
  version: number
  clientItemId: string
  traceId: string
  timestamp: string
  state: string
  expected: JevRelabelExpected
  stratum: EJevLabelStratum
  inclusionProbability: number
  scopeId: string
  policyId: string
  path: string | null
  metadata: Record<string, unknown>
}

const metadataSchema = z.looseObject({
  stratum: z.string().min(1),
  inclusion_probability: z.number().gt(0).max(1),
  scope_id: z.string().min(1),
  policy_id: z.string().min(1),
  path: z.string().min(1).nullish(),
})

const itemSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().min(1),
  client_item_id: z.string().min(1),
  source_trace_id: z.string().min(1),
  source_timestamp: z.string().min(1),
  archived: z.boolean().nullish(),
  input: z.object({ state: z.string().min(1) }),
  expected_output: z.object({ notify: z.boolean(), impact: z.enum(EQualityImpact) }),
  metadata: metadataSchema,
})

const pageSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  next: z.string().nullish(),
})

export class JevRelabelItemError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'JevRelabelItemError'
  }
}

type StoredItemRow = z.infer<typeof itemSchema>

const storedItemOf = ({ parsed }: { parsed: StoredItemRow }): JevRelabelStoredItem => {
  return {
    id: parsed.id,
    version: parsed.version,
    clientItemId: parsed.client_item_id,
    traceId: parsed.source_trace_id,
    timestamp: parsed.source_timestamp,
    state: parsed.input.state,
    expected: { notify: parsed.expected_output.notify, impact: parsed.expected_output.impact },
    stratum: stratumOf({ verdict: parsed.metadata.stratum }),
    inclusionProbability: parsed.metadata.inclusion_probability,
    scopeId: parsed.metadata.scope_id,
    policyId: parsed.metadata.policy_id,
    path: parsed.metadata.path ?? null,
    metadata: { ...parsed.metadata },
  }
}

export async function readActiveDatasetItems({
  api,
  datasetId,
}: {
  api: PosthogApi
  datasetId: string
}): Promise<readonly JevRelabelStoredItem[]> {
  const rows: Record<string, unknown>[] = []
  let offset = 0
  for (;;) {
    // PostHog caps this endpoint at 25 rows a page whatever limit asks, so the offset follows the
    // rows it returned rather than the limit requested.
    const page = pageSchema.parse(
      await api.request({
        method: 'GET',
        path: '/dataset_items/',
        query: {
          dataset: datasetId,
          limit: String(JEV_RELABEL_PAGE_SIZE),
          offset: String(offset),
        },
      }),
    )
    rows.push(...page.results)
    if (page.next === null || page.next === undefined) break
    if (page.results.length === 0)
      throw new JevRelabelItemError('the dataset page holds no rows but promises a next page')
    offset += page.results.length
  }
  return rows.flatMap((row) => {
    const parsed = itemSchema.parse(row)
    return parsed.archived === true ? [] : [storedItemOf({ parsed })]
  })
}
