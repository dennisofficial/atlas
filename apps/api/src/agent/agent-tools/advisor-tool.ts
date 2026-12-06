import {
  addUsage,
  advisorRequestOf,
  costOf,
  estimateCostUsd,
  EModelPurpose,
  EToolChoice,
  EToolEffect,
  NOTHING_BILLED,
  refKey,
  SchemaTool,
  TAKES_NO_PATHS,
  type AssistantPart,
  type ModelPort,
  type ModelRef,
  type ModelUsage,
  type ProviderIdentity,
  type StepReading,
  type ToolOutcome,
  type ToolRun,
  type ToolSpanDetail,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { modelLabelOf } from '../config/model-labels'

export type AdvisorModel = {
  port: ModelPort
  ref: ModelRef
  unavailable?: ModelRef | undefined
}

export type AdvisorModels = {
  main: () => ModelPort
  advisor: () => AdvisorModel
}

export type AdvisorToolArgs = {
  models: AdvisorModels
  timeoutMs?: number | undefined
}

export const ADVISOR_TIMEOUT_MS = 300_000

export const ADVISOR_TOOL_NAME = 'advisor'

const inputSchema = z.strictObject({
  question: z.string().min(1),
})

const description = [
  'Ask a stronger advisor model one specific question about this conversation.',
  'The advisor sees everything this thread has seen, including tool calls and tool results, but it cannot run tools.',
  'The advice comes back as this tool result and streams while it is written.',
  'Call it before committing to an approach on non-trivial work, after failing twice at the same problem, or before reporting hard work as done.',
  'It is slow and costly. Do not call it for routine steps.',
].join(' ')

const textOf = (parts: readonly AssistantPart[]): string =>
  parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('')

const sameModel = (left: ProviderIdentity, right: ProviderIdentity): boolean =>
  left.id === right.id && left.modelId === right.modelId

const usageDetailOf = (usage: ModelUsage | undefined): ToolSpanDetail =>
  usage === undefined
    ? {}
    : {
        'advisor.inputTokens': usage.inputTokens,
        'advisor.outputTokens': usage.outputTokens,
        'advisor.cacheReadTokens': usage.cacheReadTokens ?? 0,
        'advisor.cacheWriteTokens': usage.cacheWriteTokens ?? 0,
      }

const durationOf = (timeoutMs: number): string =>
  timeoutMs < 60_000 ? '' : ` after ${Math.round(timeoutMs / 60_000)} minutes`

const unread = (usage: ModelUsage): boolean =>
  usage.inputTokens === 0 &&
  usage.outputTokens === 0 &&
  (usage.cacheReadTokens ?? 0) === 0 &&
  (usage.cacheWriteTokens ?? 0) === 0

const readingOf = (args: {
  usage: ModelUsage | undefined
  advisor: AdvisorModel
}): StepReading | undefined => {
  if (args.usage === undefined || unread(args.usage)) return undefined
  const billed = addUsage({ billed: NOTHING_BILLED, step: args.usage })
  const cost = costOf(args.advisor.port)
  const costUsd = cost === undefined ? undefined : estimateCostUsd({ spend: billed, cost })
  return {
    ...billed,
    providerId: args.advisor.port.identity.id,
    modelId: args.advisor.port.identity.modelId,
    ...(costUsd === undefined ? {} : { costUsd }),
  }
}

const stoppedOf = (args: {
  deadline: AbortSignal
  signal: AbortSignal
  timeoutMs: number
}): string | undefined => {
  if (args.deadline.aborted) return `it timed out${durationOf(args.timeoutMs)}`
  if (args.signal.aborted) return 'the turn stopped while it was answering'
  return undefined
}

const failureOf = (args: {
  error: unknown
  deadline: AbortSignal
  signal: AbortSignal
  timeoutMs: number
}): string =>
  stoppedOf(args) ?? (args.error instanceof Error ? args.error.message : String(args.error))

const fallbackOf = (advisor: AdvisorModel): string | undefined =>
  advisor.unavailable === undefined
    ? undefined
    : `Advisor model ${modelLabelOf(advisor.unavailable)} is unavailable; answered by ${modelLabelOf(advisor.ref)}`

const failedOf = (args: {
  reason: string
  outcome: string
  advisor: AdvisorModel
  unavailable?: string | undefined
  usage?: StepReading | undefined
}): ToolOutcome => ({
  ok: false,
  reason: `the advisor did not answer: ${args.reason}. Carry on without it.`,
  spanDetail: {
    'advisor.outcome': args.outcome,
    'advisor.model': args.advisor.ref.modelId,
    ...(args.unavailable === undefined ? {} : { 'advisor.unavailable': args.unavailable }),
  },
  ...(args.usage === undefined ? {} : { usage: args.usage }),
})

export class AdvisorTool extends SchemaTool<typeof inputSchema> {
  readonly name = ADVISOR_TOOL_NAME
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS
  private readonly models: AdvisorModels
  private readonly timeoutMs: number

  constructor({ models, timeoutMs }: AdvisorToolArgs) {
    super()
    this.models = models
    this.timeoutMs = timeoutMs ?? ADVISOR_TIMEOUT_MS
  }

  protected override async run({
    input,
    signal,
    threadId,
    onOutput,
    threadRequest,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    if (threadRequest === undefined) {
      return {
        ok: false,
        reason: 'the advisor needs the thread request, and this host did not provide it',
        spanDetail: { 'advisor.outcome': 'no-thread-request' },
      }
    }

    const advisor = this.models.advisor()
    const main = this.models.main()
    const keptReasoning = sameModel(main.identity, advisor.port.identity)
    const image = advisor.port.traits?.().image
    const deadline = AbortSignal.timeout(this.timeoutMs)
    const combined = AbortSignal.any([signal, deadline])
    const unavailable = advisor.unavailable === undefined ? undefined : refKey(advisor.unavailable)

    try {
      const request = await threadRequest({
        threadId,
        provider: advisor.port.identity,
        ...(image === undefined ? {} : { imageCapabilities: image }),
      })
      const stepped = await advisor.port.step({
        assembled: advisorRequestOf({
          assembled: request.assembled,
          question: input.question,
          keepReasoning: keptReasoning,
        }),
        tools: request.tools,
        signal: combined,
        toolChoice: EToolChoice.None,
        call: { purpose: EModelPurpose.Advisor, threadId },
        onChunk: (chunk) => {
          if (chunk.type === 'text-delta') onOutput?.({ stream: 'stdout', text: chunk.text })
          return chunk
        },
      })

      const stopped = stoppedOf({ deadline, signal, timeoutMs: this.timeoutMs })
      const reading = readingOf({ usage: stepped.usage, advisor })
      if (stopped !== undefined) {
        return failedOf({
          reason: stopped,
          outcome: deadline.aborted ? 'timeout' : 'aborted',
          advisor,
          unavailable,
          ...(reading === undefined ? {} : { usage: reading }),
        })
      }

      const advice = textOf(stepped.parts)
      if (advice.trim() === '') {
        return failedOf({
          reason: 'it answered nothing',
          outcome: 'empty',
          advisor,
          unavailable,
          ...(reading === undefined ? {} : { usage: reading }),
        })
      }

      const warning = fallbackOf(advisor)
      return {
        ok: true,
        output: {
          advice,
          model: advisor.ref.modelId,
          usage: stepped.usage,
          ...(warning === undefined ? {} : { warning }),
        },
        modelText: warning === undefined ? advice : `${warning}\n\n${advice}`,
        ...(reading === undefined ? {} : { usage: reading }),
        spanDetail: {
          'advisor.model': advisor.ref.modelId,
          'advisor.keptReasoning': keptReasoning,
          ...(unavailable === undefined ? {} : { 'advisor.unavailable': unavailable }),
          ...usageDetailOf(stepped.usage),
        },
      }
    } catch (error: unknown) {
      return failedOf({
        reason: failureOf({ error, deadline, signal, timeoutMs: this.timeoutMs }),
        outcome: 'failed',
        advisor,
        unavailable,
      })
    }
  }
}
