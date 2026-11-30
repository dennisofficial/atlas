import type { BranchObservation } from '../../branches'
import type { RecordEvent } from '../../event'
import type { ScheduledRetry } from '../../retry-scheduled'
import type { WorkspaceRecord } from '../../workspace'
import { callScopeKeyOf } from '../scope-key'
import { isCached, type StepInput } from '../types'

export const EFFECT_STARTED_KIND = 'effect-started'

export type BookFact = { key: string; kind: string; seq: number; value: unknown }

export type BookState = {
  dispatched: ReadonlyMap<string, { bootId?: string | undefined }>
  firstFacts: ReadonlyMap<string, { kind: string; seq: number; value: unknown }>
  facts: readonly BookFact[]
  firstRetries: ReadonlyMap<string, ScheduledRetry>
  retries: readonly ScheduledRetry[]
  observations: ReadonlyMap<string, BranchObservation>
  workspaceRecord: WorkspaceRecord
  userSaidSeq: number
}

export const initial: BookState = {
  dispatched: new Map(),
  firstFacts: new Map(),
  facts: [],
  firstRetries: new Map(),
  retries: [],
  observations: new Map(),
  workspaceRecord: { prepared: false, failure: undefined },
  userSaidSeq: 0,
}

const scopePrefixesOf = (callId: string): readonly string[] => [`${callScopeKeyOf(callId)}.`]

const endsEffectsOf = (args: { key: string; prefixes: readonly string[] }): boolean =>
  args.prefixes.some((prefix) => args.key.startsWith(prefix))

const settleCall = (state: BookState, callId: string): BookState => {
  const prefixes = scopePrefixesOf(callId)
  const dropsEffects = state.facts.some(
    (fact) => fact.kind === EFFECT_STARTED_KIND && endsEffectsOf({ key: fact.key, prefixes }),
  )
  if (!state.dispatched.has(callId) && !dropsEffects) return state
  const dispatched = new Map(state.dispatched)
  dispatched.delete(callId)
  if (!dropsEffects) return { ...state, dispatched }
  const firstFacts = new Map(state.firstFacts)
  for (const [key, first] of state.firstFacts) {
    if (first.kind === EFFECT_STARTED_KIND && endsEffectsOf({ key, prefixes })) {
      firstFacts.delete(key)
    }
  }
  return {
    ...state,
    dispatched,
    firstFacts,
    facts: state.facts.filter(
      (fact) => !(fact.kind === EFFECT_STARTED_KIND && endsEffectsOf({ key: fact.key, prefixes })),
    ),
  }
}

const withFact = (state: BookState, fact: BookFact): BookState => {
  const firstFacts = state.firstFacts.has(fact.key)
    ? state.firstFacts
    : new Map(state.firstFacts).set(fact.key, { kind: fact.kind, seq: fact.seq, value: fact.value })
  return { ...state, facts: [...state.facts, fact], firstFacts }
}

const withRetry = (state: BookState, retry: ScheduledRetry): BookState => ({
  ...state,
  retries: [...state.retries, retry],
  firstRetries: state.firstRetries.has(retry.key)
    ? state.firstRetries
    : new Map(state.firstRetries).set(retry.key, retry),
})

const stepEvent = (state: BookState, event: RecordEvent, visible: boolean): BookState => {
  switch (event.type) {
    case 'tool-dispatched':
      if (!visible) return state
      return {
        ...state,
        dispatched: new Map(state.dispatched).set(event.callId, { bootId: event.bootId }),
      }
    case 'fact-recorded':
      if (!visible && event.kind === EFFECT_STARTED_KIND) return state
      return withFact(state, {
        key: event.key,
        kind: event.kind,
        seq: event.seq,
        value: event.value,
      })
    case 'retry-scheduled':
      return withRetry(state, {
        key: event.key,
        notBefore: event.notBefore,
        attempt: event.attempt,
        reason: event.reason,
      })
    case 'branches-observed':
      return {
        ...state,
        observations: new Map(state.observations).set(event.repo, {
          repo: event.repo,
          head: event.head,
          defaultBranch: event.defaultBranch,
          base: event.base,
          branches: event.branches,
          worktrees: event.worktrees,
          remotes: event.remotes,
          checkouts: event.checkouts,
        }),
      }
    case 'workspace-prepared':
      return { ...state, workspaceRecord: { ...state.workspaceRecord, prepared: true } }
    case 'workspace-prepare-failed':
      return {
        ...state,
        workspaceRecord: {
          ...state.workspaceRecord,
          failure: { inboxHead: event.inboxHead, reason: event.reason, at: event.at },
        },
      }
    case 'user-said':
      return { ...state, userSaidSeq: event.seq }
    default:
      return state
  }
}

export const step = (args: {
  state: BookState
  input: StepInput
  stillPending: (callId: string) => boolean
}): BookState => {
  const { state, input } = args
  const { event } = input
  if (event.type === 'tool-result' || event.type === 'tool-denied') {
    return args.stillPending(event.callId) ? state : settleCall(state, event.callId)
  }
  return isCached(input) ? stepEvent(state, event, input.visible) : state
}

export const factWith = (args: {
  state: BookState
  key: string
}): { found: boolean; value?: unknown } => {
  const first = args.state.firstFacts.get(args.key)
  return first === undefined ? { found: false } : { found: true, value: first.value }
}

export const factsWithPrefix = (args: { state: BookState; prefix: string }): readonly BookFact[] =>
  args.state.facts.filter((fact) => fact.key.startsWith(args.prefix))

export const retriesWithPrefix = (args: {
  state: BookState
  prefix: string
}): readonly ScheduledRetry[] =>
  args.state.retries.filter((retry) => retry.key.startsWith(args.prefix))
