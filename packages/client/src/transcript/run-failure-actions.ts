import { ERunRemedy } from '@dltech/atlas-core'

import type { RunAttention } from './run-attention'
import { isPendingRemedy, PENDING_LABELS, type PendingRemedy } from './run-attention-pending'

export type RunFailureAction = {
  id: ERunRemedy
  label: string
  primary: boolean
  disabled: boolean
  pending?: true
  pendingLabel?: string
}

export const RUN_REMEDY_LABELS: Record<ERunRemedy, string> = {
  [ERunRemedy.Retry]: 'Retry',
  [ERunRemedy.Resume]: 'Resume',
  [ERunRemedy.FixCredential]: 'Update key',
  [ERunRemedy.SwitchModel]: 'Switch model',
  [ERunRemedy.OpenAgent]: 'View agent',
  [ERunRemedy.Compact]: 'Compact',
}

type Offered = Omit<RunFailureAction, 'primary'>

const offeredOf = (args: {
  entry: RunAttention['remedies'][number]
  pending: PendingRemedy | null
}): Offered => {
  const { entry, pending } = args
  const base = {
    id: entry.remedy,
    label: RUN_REMEDY_LABELS[entry.remedy],
    disabled: !entry.enabled,
  }
  if (!isPendingRemedy(entry.remedy) || entry.remedy !== pending) return base
  return { ...base, disabled: true, pending: true, pendingLabel: PENDING_LABELS[entry.remedy] }
}

const withSwitchModel = (offered: readonly Offered[]): Offered[] => {
  if (offered.some((action) => action.id === ERunRemedy.SwitchModel)) return [...offered]
  return [
    ...offered,
    {
      id: ERunRemedy.SwitchModel,
      label: RUN_REMEDY_LABELS[ERunRemedy.SwitchModel],
      disabled: false,
    },
  ]
}

export function runFailureActionsOf(args: {
  attention: RunAttention
  agentId: string | undefined
  pending?: PendingRemedy | null
}): RunFailureAction[] {
  const { attention, agentId, pending = null } = args
  const offered = attention.remedies
    .filter((entry) => entry.remedy !== ERunRemedy.OpenAgent || agentId !== undefined)
    .map((entry) => offeredOf({ entry, pending }))
  return withSwitchModel(offered).map((action, index) => ({
    ...action,
    primary: index === 0,
    disabled:
      action.disabled || (pending === ERunRemedy.Retry && action.id === ERunRemedy.SwitchModel),
  }))
}
