import { EInputKind } from '../../input-events'
import { isCached, type StepInput } from '../types'
import { callScopeKeyOf } from '../scope-key'
import { STOP_OWED_KIND, STOP_PAID_KIND } from '../../stop-debts'

export const MARK_SET_LIMIT = 256

export type MarksFold = {
  firstPostedInboxId: number | undefined
  holdsWorktree: boolean
  oomIncidentIds: readonly string[]
  fellBackAgents: readonly string[]
  owedStopScopes: ReadonlyMap<string, number>
}

export const initial: MarksFold = {
  firstPostedInboxId: undefined,
  holdsWorktree: false,
  oomIncidentIds: [],
  fellBackAgents: [],
  owedStopScopes: new Map(),
}

const newest = (values: readonly string[], value: string): readonly string[] =>
  values.includes(value) ? values : [...values, value].slice(-MARK_SET_LIMIT)

const scopeOfFact = (args: { key: string; kind: string }): string | undefined => {
  const prefix = `${args.kind}:`
  return args.key.startsWith(prefix) ? args.key.slice(prefix.length) : undefined
}

const withoutScope = (scopes: ReadonlyMap<string, number>, scope: string) => {
  if (!scopes.has(scope)) return scopes
  const next = new Map(scopes)
  next.delete(scope)
  return next
}

export const step = (fold: MarksFold, input: StepInput): MarksFold => {
  if (!isCached(input)) return fold
  const { event } = input
  switch (event.type) {
    case 'input-posted':
      if (fold.firstPostedInboxId !== undefined || event.kind !== EInputKind.Message) return fold
      return { ...fold, firstPostedInboxId: event.inboxId }
    case 'worktree-entered':
      return fold.holdsWorktree ? fold : { ...fold, holdsWorktree: true }
    case 'pod-ran-out-of-memory':
      return { ...fold, oomIncidentIds: newest(fold.oomIncidentIds, event.incidentId) }
    case 'model-fell-back':
      if (event.agentId === undefined) return fold
      return { ...fold, fellBackAgents: newest(fold.fellBackAgents, event.agentId) }
    case 'tool-dispatched':
      return {
        ...fold,
        owedStopScopes: withoutScope(fold.owedStopScopes, callScopeKeyOf(event.callId)),
      }
    case 'fact-recorded': {
      if (event.kind !== STOP_OWED_KIND && event.kind !== STOP_PAID_KIND) return fold
      const scope = scopeOfFact(event)
      if (scope === undefined) return fold
      if (event.kind === STOP_PAID_KIND) {
        return { ...fold, owedStopScopes: withoutScope(fold.owedStopScopes, scope) }
      }
      return { ...fold, owedStopScopes: new Map(fold.owedStopScopes).set(scope, event.seq) }
    }
    default:
      return fold
  }
}

export const owedStopScopesOfFold = (fold: MarksFold): readonly string[] => [
  ...fold.owedStopScopes.keys(),
]
