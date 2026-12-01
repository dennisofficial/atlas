import { ERunRemedy } from '@dltech/atlas-core'
import type { RunFailureAction } from '@dltech/atlas-client/transcript'
import type { RunAttentionAction } from '@dltech/atlas-ui/ai/run-attention-strip'

export type RunRemedyHandlers = {
  retry: () => void
  resume: () => void
  fixCredential: () => void
  switchModel: () => void
  openAgent: (agentId: string) => void
  compact: () => void
}

const NOTHING = (): void => undefined

export function runAttentionActionsOf(args: {
  actions: readonly RunFailureAction[]
  agentId: string | undefined
  handlers: RunRemedyHandlers
}): RunAttentionAction[] {
  const { agentId, handlers } = args
  const selectors: Record<ERunRemedy, () => void> = {
    [ERunRemedy.Retry]: handlers.retry,
    [ERunRemedy.Resume]: handlers.resume,
    [ERunRemedy.FixCredential]: handlers.fixCredential,
    [ERunRemedy.SwitchModel]: handlers.switchModel,
    [ERunRemedy.OpenAgent]: () => (agentId === undefined ? undefined : handlers.openAgent(agentId)),
    [ERunRemedy.Compact]: handlers.compact,
  }
  return args.actions.map((action) => ({
    ...action,
    onSelect: action.pending === true ? NOTHING : selectors[action.id],
  }))
}
