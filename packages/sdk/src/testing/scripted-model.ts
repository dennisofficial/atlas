import type {
  LanguageModelV4,
  LanguageModelV4GenerateResult,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from '@ai-sdk/provider'
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test'

export type ScriptedToolCall = {
  /** The tool to call. */
  name: string
  /** The input the tool receives. Defaults to `{}`. */
  input?: unknown
  /** The call id the record uses. Defaults to `call_<step>_<index>`. */
  id?: string
}

export type ScriptedUsage = {
  /** The prompt tokens the step reports. */
  inputTokens?: number
  /** The completion tokens the step reports. */
  outputTokens?: number
  /** The prompt tokens served from the cache. */
  cacheReadTokens?: number
  /** The prompt tokens written to the cache. */
  cacheWriteTokens?: number
}

export type ScriptedStep =
  | string
  | {
      /** The text the model says in this step. */
      text?: string | undefined
      /** The tools the model calls in this step. */
      toolCalls?: readonly ScriptedToolCall[] | undefined
      /** The tokens the step reports to the spend ledger. */
      usage?: ScriptedUsage | undefined
      /** Split the text into deltas over this many milliseconds, to test a streamed reply. */
      streamMs?: number | undefined
      /** Fail the step with this error instead of answering. */
      error?: unknown
    }

export type ScriptedModelOptions = {
  /** The provider id the model reports. Defaults to `scripted`. */
  provider?: string
  /** The model id the model reports. Defaults to `scripted`. */
  modelId?: string
}

type Step = {
  text?: string
  calls: readonly ScriptedToolCall[]
  usage?: ScriptedUsage
  streamMs?: number
  error?: unknown
}

const TEXT_ID = 'text_0'

const normalize = (step: ScriptedStep): Step => {
  if (typeof step === 'string') return { text: step, calls: [] }
  return {
    calls: step.toolCalls ?? [],
    ...(step.text === undefined ? {} : { text: step.text }),
    ...(step.usage === undefined ? {} : { usage: step.usage }),
    ...(step.streamMs === undefined ? {} : { streamMs: step.streamMs }),
    ...(step.error === undefined ? {} : { error: step.error }),
  }
}

const usageOf = (usage: ScriptedUsage | undefined): LanguageModelV4Usage => ({
  inputTokens: {
    total: usage?.inputTokens,
    noCache: usage?.inputTokens,
    cacheRead: usage?.cacheReadTokens,
    cacheWrite: usage?.cacheWriteTokens,
  },
  outputTokens: {
    total: usage?.outputTokens,
    text: usage?.outputTokens,
    reasoning: undefined,
  },
})

const callIdOf = (call: ScriptedToolCall, step: number, index: number): string =>
  call.id ?? `call_${step}_${index}`

const finishOf = (args: {
  calls: readonly unknown[]
  error: boolean
  usage: ScriptedUsage | undefined
}) => ({
  type: 'finish' as const,
  usage: usageOf(args.usage),
  finishReason: {
    unified: args.error
      ? ('error' as const)
      : args.calls.length > 0
        ? ('tool-calls' as const)
        : ('stop' as const),
    raw: undefined,
  },
})

const STREAM_PIECES = 32

const textPartsOf = (text: string): readonly LanguageModelV4StreamPart[] => {
  const pieces = Math.max(1, Math.min(STREAM_PIECES, text.length))
  const boundary = (index: number): number => Math.round((index * text.length) / pieces)
  const parts: LanguageModelV4StreamPart[] = [{ type: 'text-start', id: TEXT_ID }]
  for (let index = 0; index < pieces; index += 1) {
    parts.push({
      type: 'text-delta',
      id: TEXT_ID,
      delta: text.slice(boundary(index), boundary(index + 1)),
    })
  }
  return [...parts, { type: 'text-end', id: TEXT_ID }]
}

const streamPartsOf = (step: Step, at: number): readonly LanguageModelV4StreamPart[] => {
  const parts: LanguageModelV4StreamPart[] = [{ type: 'stream-start', warnings: [] }]
  if (step.error !== undefined) return [...parts, { type: 'error', error: step.error }]
  if (step.text !== undefined && step.text !== '') parts.push(...textPartsOf(step.text))
  step.calls.forEach((call, index) => {
    parts.push({
      type: 'tool-call',
      toolCallId: callIdOf(call, at, index),
      toolName: call.name,
      input: JSON.stringify(call.input ?? {}),
    })
  })
  return parts
}

const generateResultOf = (step: Step, at: number): LanguageModelV4GenerateResult => {
  if (step.error !== undefined) throw step.error
  const content: LanguageModelV4GenerateResult['content'] = []
  if (step.text !== undefined && step.text !== '') content.push({ type: 'text', text: step.text })
  step.calls.forEach((call, index) => {
    content.push({
      type: 'tool-call',
      toolCallId: callIdOf(call, at, index),
      toolName: call.name,
      input: JSON.stringify(call.input ?? {}),
    })
  })
  return {
    content,
    finishReason: {
      unified: step.calls.length > 0 ? 'tool-calls' : 'stop',
      raw: undefined,
    },
    usage: usageOf(step.usage),
    warnings: [],
  }
}

class Script {
  private cursor = 0

  constructor(private readonly steps: readonly Step[]) {}

  next(): { step: Step; at: number } {
    const step = this.steps[this.cursor]
    const at = this.cursor + 1
    this.cursor += 1
    if (step === undefined) {
      throw new Error(`the scripted model ran out of steps after ${this.cursor - 1} model calls`)
    }
    return { step, at }
  }
}

/** A model that replays fixed steps, so a test or eval calls no provider. */
export const scriptedModel = (
  steps: readonly ScriptedStep[],
  options?: ScriptedModelOptions,
): LanguageModelV4 => {
  const resolved = options ?? {}
  const script = new Script(steps.map(normalize))
  return new MockLanguageModelV4({
    provider: resolved.provider ?? 'scripted',
    modelId: resolved.modelId ?? 'scripted',
    doStream: async () => {
      const { step, at } = script.next()
      return {
        stream: simulateReadableStream({
          chunks: [
            ...streamPartsOf(step, at),
            finishOf({
              calls: step.calls,
              error: step.error !== undefined,
              usage: step.usage,
            }),
          ],
          ...(step.streamMs === undefined
            ? {}
            : { chunkDelayInMs: step.streamMs / (STREAM_PIECES * 2) }),
        }),
      }
    },
    doGenerate: async () => {
      const { step, at } = script.next()
      return generateResultOf(step, at)
    },
  })
}
