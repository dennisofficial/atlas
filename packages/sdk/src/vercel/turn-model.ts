import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4GenerateResult,
  LanguageModelV4Reasoning,
  LanguageModelV4StreamPart,
  LanguageModelV4StreamResult,
  LanguageModelV4Text,
} from '@ai-sdk/provider'

import type { Agent } from '../types'
import type { VercelCallInput } from './input'
import { runAtlasTurn, type TurnSink } from './turn'

export type AtlasTurnModelArgs = {
  agent: Agent
  call: VercelCallInput
  modelId: string
}

const contentOf = (parts: readonly LanguageModelV4StreamPart[]): LanguageModelV4Content[] => {
  const content: LanguageModelV4Content[] = []
  const texts = new Map<string, LanguageModelV4Text>()
  const reasonings = new Map<string, LanguageModelV4Reasoning>()
  for (const part of parts) {
    if (part.type === 'text-start') {
      const block: LanguageModelV4Text = { type: 'text', text: '' }
      texts.set(part.id, block)
      content.push(block)
    } else if (part.type === 'text-delta') {
      const block = texts.get(part.id)
      if (block !== undefined) block.text += part.delta
    } else if (part.type === 'reasoning-start') {
      const block: LanguageModelV4Reasoning = { type: 'reasoning', text: '' }
      reasonings.set(part.id, block)
      content.push(block)
    } else if (part.type === 'reasoning-delta') {
      const block = reasonings.get(part.id)
      if (block !== undefined) block.text += part.delta
    } else if (
      part.type === 'tool-call' ||
      part.type === 'tool-result' ||
      part.type === 'tool-approval-request'
    ) {
      content.push(part)
    } else if (part.type === 'error') {
      throw part.error
    }
  }
  return content
}

export class AtlasTurnModel implements LanguageModelV4 {
  readonly specificationVersion = 'v4' as const
  readonly provider = 'atlas'
  readonly modelId: string
  readonly supportedUrls = {}
  private readonly agent: Agent
  private readonly call: VercelCallInput

  constructor(args: AtlasTurnModelArgs) {
    this.agent = args.agent
    this.call = args.call
    this.modelId = args.modelId
  }

  async doGenerate(options: LanguageModelV4CallOptions): Promise<LanguageModelV4GenerateResult> {
    const parts: LanguageModelV4StreamPart[] = []
    const result = await runAtlasTurn({
      agent: this.agent,
      call: this.call,
      signal: options.abortSignal,
      emit: (part) => parts.push(part),
    })
    return {
      content: contentOf(parts),
      finishReason: result.finishReason,
      usage: result.usage,
      warnings: [],
    }
  }

  async doStream(options: LanguageModelV4CallOptions): Promise<LanguageModelV4StreamResult> {
    const agent = this.agent
    const call = this.call
    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      async start(controller) {
        const emit: TurnSink = (part) => controller.enqueue(part)
        try {
          const result = await runAtlasTurn({
            agent,
            call,
            signal: options.abortSignal,
            emit,
          })
          controller.enqueue({
            type: 'finish',
            finishReason: result.finishReason,
            usage: result.usage,
          })
        } catch (error) {
          controller.enqueue({ type: 'error', error })
        } finally {
          controller.close()
        }
      },
    })
    return { stream }
  }
}
