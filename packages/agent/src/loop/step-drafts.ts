import {
  contextBreakdownOf,
  costOf,
  EFinishReason,
  estimateCostUsd,
  type EventDraft,
  type ModelStepResult,
  type ModelToolCall,
  type ModelTraits,
  type ProviderIdentity,
  type StepReading,
  tokenSpendOf,
} from '@dltech/atlas-core'

const INTERRUPTED_BEFORE_RUNNING = 'the developer interrupted the turn before this tool ran'

const calledDraft = (args: {
  call: ModelToolCall
  ordinal: number
  cwd?: string | undefined
}): EventDraft => ({
  type: 'tool-called',
  callId: args.call.callId,
  name: args.call.name,
  input: args.call.input,
  ordinal: args.ordinal,
  ...(args.call.precedingParts === undefined ? {} : { precedingParts: args.call.precedingParts }),
  ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
})

export type StepDraftsArgs = {
  result: ModelStepResult
  model?: { identity?: ProviderIdentity; traits?: () => ModelTraits } | undefined
  sizes?: Readonly<Record<string, number>> | undefined
  cwd?: string | undefined
  preferBilledUsd?: boolean | undefined
}

const costUsdOf = (args: {
  usage: NonNullable<ModelStepResult['usage']>
  billedUsd: ModelStepResult['billedUsd']
  cost: ReturnType<typeof costOf>
  preferBilledUsd: boolean | undefined
}): number | undefined => {
  const estimated =
    args.cost === undefined
      ? undefined
      : estimateCostUsd({ spend: tokenSpendOf(args.usage), cost: args.cost })
  if (args.preferBilledUsd === true) return args.billedUsd ?? estimated
  return estimated
}

const readingOf = ({
  result,
  model,
  sizes,
  preferBilledUsd,
}: StepDraftsArgs): StepReading | undefined => {
  if (result.usage === undefined) return undefined
  const contextWindow = model === undefined ? 0 : (model.traits?.().contextWindow ?? 0)
  const requestChars = sizes?.total ?? 0
  const costUsd = costUsdOf({
    usage: result.usage,
    billedUsd: result.billedUsd,
    cost: model === undefined ? undefined : costOf(model),
    preferBilledUsd,
  })
  const breakdown =
    sizes === undefined
      ? undefined
      : contextBreakdownOf({
          sizes,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
        })
  return {
    ...result.usage,
    ...(contextWindow > 0 ? { contextWindow } : {}),
    ...(requestChars > 0 ? { requestChars } : {}),
    ...(model?.identity === undefined
      ? {}
      : { providerId: model.identity.id, modelId: model.identity.modelId }),
    ...(costUsd === undefined ? {} : { costUsd }),
    ...(breakdown === undefined ? {} : { breakdown }),
  }
}

const withStepUsage = ({
  drafts,
  step,
}: {
  drafts: EventDraft[]
  step: StepDraftsArgs
}): EventDraft[] => {
  const [first, ...rest] = drafts
  const usage = readingOf(step)
  if (usage === undefined || first === undefined) return drafts
  if (first.type !== 'assistant-said' && first.type !== 'tool-called') return drafts
  return [{ ...first, usage }, ...rest]
}

const finishOf = (result: ModelStepResult): EFinishReason =>
  result.finishReason === EFinishReason.ToolCalls && result.toolCalls.length === 0
    ? EFinishReason.Other
    : result.finishReason

export function draftsFor(step: StepDraftsArgs): EventDraft[] {
  const { result } = step
  const drafts: EventDraft[] = []
  if (result.parts.length > 0)
    drafts.push({
      type: 'assistant-said',
      parts: result.parts,
      finish: finishOf(result),
      ...(result.ranFast === true ? { fast: true } : {}),
    })

  result.toolCalls.forEach((call, ordinal) => {
    drafts.push(calledDraft({ call, ordinal, cwd: step.cwd }))
  })

  return withStepUsage({ drafts, step })
}

export function handoffAbortedDrafts(step: StepDraftsArgs): EventDraft[] {
  if (step.result.parts.length === 0) return []
  return withStepUsage({
    drafts: [
      { type: 'assistant-said', parts: step.result.parts, interrupted: true, aborted: 'handoff' },
    ],
    step,
  })
}

export const OPERATOR_STOP_REASON = 'stop'

export function interruptedDrafts(step: StepDraftsArgs & { stopped?: boolean }): EventDraft[] {
  const { result } = step
  const drafts: EventDraft[] = []
  if (result.parts.length > 0)
    drafts.push({
      type: 'assistant-said',
      parts: result.parts,
      interrupted: true,
      ...(step.stopped === true ? { stopped: true } : {}),
    })

  result.toolCalls.forEach((call, ordinal) => {
    drafts.push(calledDraft({ call, ordinal, cwd: step.cwd }))
    drafts.push({
      type: 'tool-denied',
      callId: call.callId,
      name: call.name,
      reason: INTERRUPTED_BEFORE_RUNNING,
      interrupted: true,
    })
  })

  return withStepUsage({ drafts, step })
}
