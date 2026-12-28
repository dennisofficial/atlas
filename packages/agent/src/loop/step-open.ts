import {
  contextWindowOf,
  EReliefDecision,
  projectedRequestTokens,
  requestSizeOf,
  type Assembled,
  type Event,
  type ModelUsage,
  type RunId,
  type ThreadId,
  type ToolDeclaration,
} from '@dltech/atlas-core'

import { EReliefOutcome } from './context-relief'
import type { PauseSignal } from './pause-signal'
import { prepareStepAssembly, preparedFailureMessage, type StepPrepareDeps } from './step-prepare'
import type { TurnPosition } from './turn-position-state'
import type { TrackedTurnDeps } from './tracked-turn-deps'

export type OpenedStep =
  | { kind: 'failed'; message: string; cause: unknown }
  | { kind: 'handoff-paused' }
  | { kind: 'rotated' }
  | { kind: 'nudged' }
  | { kind: 'reopened' }
  | { kind: 'ready'; assembled: Assembled; tools: readonly ToolDeclaration[] }

type Relief = 'ready' | 'rotated' | 'nudged' | 'handoff-paused'

const RELIEF_OF_OUTCOME: Readonly<Record<EReliefOutcome, Relief>> = {
  [EReliefOutcome.Rotated]: 'rotated',
  [EReliefOutcome.Nudged]: 'nudged',
  [EReliefOutcome.Held]: 'ready',
}

const reliefOutcomeOf = async (args: {
  deps: TrackedTurnDeps
  events: readonly Event[]
  sizes: Readonly<Record<string, number>>
  threadId: ThreadId
  signal: AbortSignal
  pause: PauseSignal | undefined
  countSpend: ((usage: ModelUsage | undefined, billedUsd?: number | undefined) => void) | undefined
}): Promise<Relief> => {
  const relief = args.deps.contextRelief
  if (relief === undefined) return 'ready'
  const window = contextWindowOf(args.deps.model)
  const projected = projectedRequestTokens({
    events: args.events,
    nextRequestChars: args.sizes.total ?? 0,
  })
  const choice = relief.decide({ events: args.events, projected, window })
  if (choice.kind === EReliefDecision.Hold) return 'ready'
  const release = args.pause?.beginStepSettle()
  try {
    const outcome = await relief.relieve({
      threadId: args.threadId,
      choice,
      projected,
      window,
      sizes: args.sizes,
      signal: args.signal,
      ...(args.countSpend === undefined ? {} : { countSpend: args.countSpend }),
    })
    if (args.pause?.paused === true) return 'handoff-paused'
    return RELIEF_OF_OUTCOME[outcome]
  } catch {
    return args.pause?.paused === true ? 'handoff-paused' : 'ready'
  } finally {
    release?.()
  }
}

const settleRelief = async (args: {
  deps: TrackedTurnDeps
  events: readonly Event[]
  projected: number | null
  window: number
  wait: boolean
  signal: AbortSignal
}): Promise<boolean> => {
  try {
    return (
      (await args.deps.contextRelief?.beforeStep?.({
        events: args.events,
        projected: args.projected,
        window: args.window,
        wait: args.wait,
        signal: args.signal,
      })) === true
    )
  } catch {
    return false
  }
}

export async function openStep(args: {
  deps: TrackedTurnDeps
  preparedAssembly: StepPrepareDeps
  position: TurnPosition
  events: readonly Event[]
  threadId: ThreadId
  runId: RunId
  signal: AbortSignal
  pause: PauseSignal | undefined
  onSpend: ((usage: ModelUsage | undefined, billedUsd?: number | undefined) => void) | undefined
}): Promise<OpenedStep> {
  const prepared = await prepareStepAssembly(args.preparedAssembly, {
    threadId: args.threadId,
    step: args.position.modelSteps,
    previous: args.position.previous,
    signal: args.signal,
  })
  if (!prepared.ok) return { kind: 'failed', ...preparedFailureMessage(prepared) }
  const assembled = prepared.assembled
  args.position.previous = assembled
  const tools = args.deps.tools()
  const sizes = requestSizeOf({ assembled, tools })
  const landed = await settleRelief({
    deps: args.deps,
    events: args.events,
    projected: projectedRequestTokens({
      events: args.events,
      nextRequestChars: sizes.total ?? 0,
    }),
    window: contextWindowOf(args.deps.model),
    wait: args.position.summaryWaited !== true,
    signal: args.signal,
  })
  if (landed) {
    args.position.summaryWaited = true
    return { kind: 'reopened' }
  }
  args.position.summaryWaited = false
  const relief = await reliefOutcomeOf({
    deps: args.deps,
    events: args.events,
    sizes,
    threadId: args.threadId,
    signal: args.signal,
    pause: args.pause,
    countSpend: args.onSpend,
  })
  if (relief !== 'ready') return { kind: relief }
  return { kind: 'ready', assembled, tools }
}
