import type { LanguageModelV4StreamPart, LanguageModelV4Usage } from '@ai-sdk/provider'

import type { EFinishReason, Event, JsonValue, ModelUsage, RunId } from '@dltech/atlas-core'

export type CommittedTurn = {
  finish: EFinishReason | undefined
  usage: ModelUsage | undefined
}

type StepCommit = {
  runId: RunId
  seq: number
  usage?: ModelUsage | undefined
  finish?: EFinishReason | undefined
}

const commitOf = (event: Event): StepCommit | undefined => {
  const finish = event.type === 'assistant-said' ? event.finish : undefined
  const usage = 'usage' in event ? event.usage : undefined
  if (finish === undefined && usage === undefined) return undefined
  return {
    runId: event.runId,
    seq: event.seq,
    ...(usage === undefined ? {} : { usage }),
    ...(finish === undefined ? {} : { finish }),
  }
}

const finishOf = (steps: readonly StepCommit[]): EFinishReason | undefined => {
  let finish: EFinishReason | undefined
  for (const step of steps) if (step.finish !== undefined) finish = step.finish
  return finish
}

const usageOf = (steps: readonly StepCommit[]): ModelUsage | undefined => {
  let inputTokens = 0
  let outputTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  let seen = false
  let cached = false
  for (const step of steps) {
    const usage = step.usage
    if (usage === undefined) continue
    seen = true
    inputTokens += usage.inputTokens
    outputTokens += usage.outputTokens
    if (usage.cacheReadTokens !== undefined || usage.cacheWriteTokens !== undefined) cached = true
    cacheReadTokens += usage.cacheReadTokens ?? 0
    cacheWriteTokens += usage.cacheWriteTokens ?? 0
  }
  if (!seen) return undefined
  return {
    inputTokens,
    outputTokens,
    ...(cached ? { cacheReadTokens, cacheWriteTokens } : {}),
  }
}

export class TurnReadings {
  private readonly steps = new Map<string, StepCommit>()

  record(event: Event): void {
    const step = commitOf(event)
    if (step !== undefined) this.steps.set(event.id, step)
  }

  committedOf(runId: RunId): CommittedTurn {
    const steps = [...this.steps.values()]
      .filter((step) => step.runId === runId)
      .sort((left, right) => left.seq - right.seq)
    return { finish: finishOf(steps), usage: usageOf(steps) }
  }
}

const noCacheOf = (usage: ModelUsage | undefined): number | undefined =>
  usage === undefined
    ? undefined
    : Math.max(0, usage.inputTokens - (usage.cacheReadTokens ?? 0) - (usage.cacheWriteTokens ?? 0))

export const vercelUsageOf = (usage: ModelUsage | undefined): LanguageModelV4Usage => ({
  inputTokens: {
    total: usage?.inputTokens,
    noCache: noCacheOf(usage),
    cacheRead: usage?.cacheReadTokens,
    cacheWrite: usage?.cacheWriteTokens,
  },
  outputTokens: { total: usage?.outputTokens, text: usage?.outputTokens, reasoning: undefined },
})

const jsonOf = (value: unknown): NonNullable<JsonValue> => {
  const parsed = JSON.parse(JSON.stringify(value ?? null)) as JsonValue
  return parsed === null ? '' : parsed
}

export const toolResultOf = (
  row: Extract<Event, { type: 'tool-result' }>,
): LanguageModelV4StreamPart => ({
  type: 'tool-result',
  toolCallId: String(row.callId),
  toolName: row.name,
  result: jsonOf(row.output ?? row.modelText ?? row.error?.message ?? null),
  ...(row.error === undefined && row.interrupted !== true ? {} : { isError: true }),
  dynamic: true,
})

export const toolDeniedOf = (
  row: Extract<Event, { type: 'tool-denied' }>,
): LanguageModelV4StreamPart => ({
  type: 'tool-result',
  toolCallId: String(row.callId),
  toolName: row.name,
  result: jsonOf({ message: row.reason }),
  isError: true,
  dynamic: true,
  providerMetadata: { atlas: { approvalDenied: true } },
})
