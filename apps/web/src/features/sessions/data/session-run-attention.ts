import {
  runFailureViewOf,
  type RunAttention,
  type PendingRemedy,
} from '@dltech/atlas-client/transcript'

import { runAttentionActionsOf } from '@/features/threads/data/run-attention-actions'
import type { RunFailureCardProps } from '@/features/threads/transcript/run-failure-card'

export function sessionFailureCardOf(args: {
  attention: RunAttention
  accountLabelOf: (accountId: string) => string | undefined
  pending?: PendingRemedy | null
  handlers: {
    retry: () => void
    fixCredential: () => void
    switchModel: () => void
    openAgent: (agentId: string) => void
  }
}): RunFailureCardProps {
  const { attention, handlers } = args
  const view = runFailureViewOf({
    attention,
    accountLabelOf: args.accountLabelOf,
    pending: args.pending ?? null,
  })
  const actions = runAttentionActionsOf({
    actions: view.actions,
    agentId: attention.failure?.agent?.agentId,
    handlers: { ...handlers, resume: handlers.retry, compact: () => undefined },
  })
  return { ...view, actions }
}
