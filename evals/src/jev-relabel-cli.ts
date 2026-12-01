import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ArgParseError, parseArgs, requireValue } from './args'
import { writeFileAtomic } from './atomic'
import { JEV_LABEL_MODELS } from '../code-quality/jev-label-answer'
import { createGatewayLabeller, JEV_LABEL_GATEWAY_KEY_ENV } from '../code-quality/jev-label-gateway'
import {
  JEV_LABEL_DATASET_ID,
  JEV_LABEL_REVIEW_QUEUE_ID,
  JEV_LABEL_SCORE_DEFINITION_ID,
} from '../code-quality/jev-label'
import { formatJevLabelRow, parseJevLabelRows } from '../code-quality/jev-label-row'
import { applyJevRelabel } from '../code-quality/jev-relabel-apply'
import {
  formatJevRelabelChanges,
  formatJevRelabelReport,
  planJevRelabel,
  relabelItems,
} from '../code-quality/jev-relabel'
import { readActiveDatasetItems } from '../code-quality/jev-relabel-items'
import { createPosthogApi, POSTHOG_KEY_ENV } from '../code-quality/posthog-api'

const JEV_RELABEL_SPEC = {
  '--out-dir': 'value',
  '--dataset': 'value',
  '--definition': 'value',
  '--queue': 'value',
  '--models': 'value',
  '--rubric': 'value',
  '--apply': 'flag',
} as const

const DEFAULT_RUBRIC_URL = new URL('../code-quality/srp-label-rubric.md', import.meta.url)

const keyOf = ({
  name,
  env,
}: {
  name: string
  env: Record<string, string | undefined>
}): string => {
  const value = env[name]
  if (value === undefined || value === '') throw new ArgParseError(`eval:jev-relabel needs ${name}`)
  return value
}

const readOptional = async ({ path }: { path: string }): Promise<string | null> => {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

export async function handleJevRelabelCommand({
  argv,
  env = process.env,
}: {
  argv: readonly string[]
  env?: Record<string, string | undefined>
}): Promise<number> {
  const args = parseArgs({ argv, spec: JEV_RELABEL_SPEC })
  const outDir = requireValue({ args, key: '--out-dir' })
  const apply = args.flags['--apply'] === true
  const models = (args.values['--models'] ?? JEV_LABEL_MODELS.join(',')).split(',')
  const scoreDefinitionId = args.values['--definition'] ?? JEV_LABEL_SCORE_DEFINITION_ID
  const reviewQueueId = args.values['--queue'] ?? JEV_LABEL_REVIEW_QUEUE_ID
  const api = createPosthogApi({ apiKey: keyOf({ name: POSTHOG_KEY_ENV, env }) })
  const items = await readActiveDatasetItems({
    api,
    datasetId: args.values['--dataset'] ?? JEV_LABEL_DATASET_ID,
  })

  const labelsPath = join(outDir, 'labels.jsonl')
  const storedLabels = await readOptional({ path: labelsPath })
  const relabelledAt = new Date().toISOString()
  let rows = storedLabels === null ? null : parseJevLabelRows({ text: storedLabels })
  if (rows === null) {
    const rubric = await readFile(args.values['--rubric'] ?? DEFAULT_RUBRIC_URL, 'utf8')
    rows = await relabelItems({
      items,
      labeller: createGatewayLabeller({
        apiKey: keyOf({ name: JEV_LABEL_GATEWAY_KEY_ENV, env }),
      }),
      rubric,
      models,
      labelledAt: relabelledAt,
    })
    await writeFileAtomic({
      path: labelsPath,
      content: `${rows.map((row) => formatJevLabelRow({ row })).join('\n')}\n`,
    })
  } else {
    console.log(`labels: reusing ${labelsPath}`)
  }

  const plan = planJevRelabel({ rows, items })
  console.log(formatJevRelabelReport({ plan, rows, items }))
  console.log(`models: ${models.join(', ')}`)
  console.log(`labels: ${labelsPath}`)
  for (const line of formatJevRelabelChanges({ changes: plan.flips })) console.log(`flip: ${line}`)
  if (!apply) {
    console.log('dry run: no dataset item and no trace review changed')
    return plan.errors === 0 ? 0 : 1
  }

  const outcome = await applyJevRelabel({
    api,
    plan,
    scoreDefinitionId,
    reviewQueueId,
    relabelledAt,
  })
  console.log(
    `dataset items: ${outcome.patched} patched, ${outcome.archived} archived, ${plan.unchanged} unchanged`,
  )
  console.log(
    `reviews: ${outcome.reviewsCreated} created, ${outcome.reviewsUpdated} updated, ${outcome.queued} queued, ${outcome.queueRefused} not queueable`,
  )
  for (const failure of outcome.failures) console.log(`failure: ${failure}`)
  return outcome.failures.length === 0 && plan.errors === 0 ? 0 : 1
}
