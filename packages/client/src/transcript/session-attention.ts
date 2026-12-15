import {
  ERunRemedy,
  SUPERSEDED_BY,
  providerLabelOf,
  remediesOf,
  type RecordEvent,
  type RunFailure,
} from '@dltech/atlas-core'

import { BUSY_REASON, runAttentionCopy, type RunAttention } from './run-attention'
import { runFailureActionsOf, type RunFailureAction } from './run-failure-actions'
import type { PendingRemedy } from './run-attention-pending'

type RunFailedEvent = Extract<RecordEvent, { type: 'run-failed' }>

export type RunFailureView = {
  title: string
  detail: string
  meta?: string
  actions: RunFailureAction[]
}

const RUN_GATED: ReadonlySet<ERunRemedy> = new Set([
  ERunRemedy.Retry,
  ERunRemedy.Resume,
  ERunRemedy.Compact,
])

const isRunFailed = (event: RecordEvent): event is RunFailedEvent => event.type === 'run-failed'

const supersedesFailure = (event: RecordEvent): boolean =>
  SUPERSEDED_BY['run-failed'].includes(event.type)

const superseded = (args: { events: readonly RecordEvent[]; seq: number }): boolean =>
  args.events.some((event) => event.seq > args.seq && supersedesFailure(event))

export function sessionAttentionOf(args: {
  events: readonly RecordEvent[]
  working: boolean
}): RunAttention | null {
  const failed = args.events.filter(isRunFailed).at(-1)
  if (failed === undefined) return null
  if (superseded({ events: args.events, seq: failed.seq })) return null
  const failure: RunFailure = failed.failure
  const remedies = remediesOf(failure.kind).map((remedy) => ({
    remedy,
    enabled: !RUN_GATED.has(remedy) || !args.working,
  }))
  return {
    failure,
    message: failure.message,
    failureSeq: failed.seq,
    runId: failed.runId,
    remedies,
    dismissible: false,
    busyReason: remedies.some((entry) => !entry.enabled) ? BUSY_REASON : null,
  }
}

const metaOf = (args: {
  failure: RunFailure
  accountLabel: string | undefined
}): string | undefined => {
  const parts = [args.accountLabel, args.failure.modelId].filter(
    (part): part is string => part !== undefined && part !== '',
  )
  return parts.length === 0 ? undefined : parts.join(', ')
}

export function runFailureViewOf(args: {
  attention: RunAttention
  accountLabelOf: (accountId: string) => string | undefined
  pending?: PendingRemedy | null
}): RunFailureView {
  const { attention } = args
  const failure = attention.failure
  const accountId = failure?.accountId
  const accountLabel = accountId === undefined ? undefined : args.accountLabelOf(accountId)
  const copy = runAttentionCopy({
    attention,
    providerLabel: providerLabelOf(failure?.providerId),
    accountLabel,
  })
  const actions = runFailureActionsOf({
    attention,
    agentId: failure?.agent?.agentId,
    pending: args.pending ?? null,
  })
  const meta = failure === null ? undefined : metaOf({ failure, accountLabel })
  return { ...copy, actions, ...(meta === undefined ? {} : { meta }) }
}
