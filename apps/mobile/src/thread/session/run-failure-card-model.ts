import {
  ERepairCardAction,
  type RepairActionSpec,
  type RepairCardAction,
  type RepairCardView,
} from '@dltech/atlas-client/settings'
import type { RunFailureAction, RunFailureView } from '@dltech/atlas-client/transcript'
import { ERunRemedy } from '@dltech/atlas-core'

export type RunFailureCardAction = {
  id: string
  label: string
  primary: boolean
  disabled: boolean
  pending: boolean
  onPress: () => void
}

export type RunFailureCardModel = {
  title: string
  detail: string
  meta: string | undefined
  notes: readonly string[]
  actions: readonly RunFailureCardAction[]
}

export type RemedyHandlers = {
  retry: () => void
  fixCredential: () => void
  switchModel: () => void
  openAgent: (agentId: string) => void
  compact: () => void
}

export type RepairHandlers = {
  retry: () => void
  providers: () => void
  select: (spec: RepairActionSpec) => void
}

const NOTHING = (): void => undefined

const remedyActionOf = (args: {
  action: RunFailureAction
  agentId: string | undefined
  handlers: RemedyHandlers
}): RunFailureCardAction => {
  const { action, agentId, handlers } = args
  const selectors: Record<ERunRemedy, () => void> = {
    [ERunRemedy.Retry]: handlers.retry,
    [ERunRemedy.Resume]: handlers.retry,
    [ERunRemedy.FixCredential]: handlers.fixCredential,
    [ERunRemedy.SwitchModel]: handlers.switchModel,
    [ERunRemedy.OpenAgent]: () => (agentId === undefined ? undefined : handlers.openAgent(agentId)),
    [ERunRemedy.Compact]: handlers.compact,
  }
  const pending = action.pending === true
  return {
    id: action.id,
    label: pending ? (action.pendingLabel ?? action.label) : action.label,
    primary: action.primary,
    disabled: action.disabled,
    pending,
    onPress: pending ? NOTHING : selectors[action.id],
  }
}

export const failureCardOf = (args: {
  view: RunFailureView
  agentId: string | undefined
  handlers: RemedyHandlers
}): RunFailureCardModel => ({
  title: args.view.title,
  detail: args.view.detail,
  meta: args.view.meta,
  notes: [],
  actions: args.view.actions.map((action) =>
    remedyActionOf({ action, agentId: args.agentId, handlers: args.handlers }),
  ),
})

export const repairCardOf = (args: {
  view: RepairCardView
  actions: readonly RepairCardAction[]
  busy: boolean
  handlers: RepairHandlers
}): RunFailureCardModel => {
  const { handlers } = args
  const pressOf = (action: RepairCardAction): (() => void) => {
    const { spec } = action
    if (action.kind === ERepairCardAction.Retry) return handlers.retry
    if (action.kind === ERepairCardAction.Providers) return handlers.providers
    return spec === undefined ? NOTHING : () => handlers.select(spec)
  }
  return {
    title: args.view.title,
    detail: args.view.detail,
    meta: undefined,
    notes: args.view.notes,
    actions: args.actions.map((action) => ({
      id: action.id,
      label: action.label,
      primary: action.primary,
      disabled: args.busy,
      pending: false,
      onPress: pressOf(action),
    })),
  }
}
