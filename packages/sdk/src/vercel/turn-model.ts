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
import { runAtlasTurn, type AtlasTurnOutcome, type TurnSink, type TurnSettled } from './turn'

export type AtlasTurnModelArgs<T = unknown> = {
  agent: Agent<T>
  call: VercelCallInput
  modelId: string
  signal?: AbortSignal | undefined
}

type Settled<T> = { ok: true; turn: TurnSettled<T> } | { ok: false; error: unknown }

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

export class AtlasTurnModel<T = unknown> implements LanguageModelV4 {
  readonly specificationVersion = 'v4' as const
  readonly provider = 'atlas'
  readonly modelId: string
  readonly supportedUrls = {}
  private readonly agent: Agent<T>
  private readonly call: VercelCallInput
  private settled: Settled<T> | undefined
  private started = false
  private readonly whenRunEnds: Promise<void>
  private endRun: () => void = () => {}
  private stopWatching: () => void = () => {}

  constructor(args: AtlasTurnModelArgs<T>) {
    this.agent = args.agent
    this.call = args.call
    this.modelId = args.modelId
    this.whenRunEnds = new Promise((resolve) => {
      this.endRun = resolve
    })
    this.watchAbort(args.signal)
  }

  private watchAbort(signal: AbortSignal | undefined): void {
    if (signal === undefined) return
    const abort = (): void => {
      if (this.started) return
      this.settleFailed(
        signal.reason instanceof Error ? signal.reason : new Error('the request was aborted'),
      )
    }
    if (signal.aborted) {
      abort()
      return
    }
    signal.addEventListener('abort', abort)
    this.stopWatching = () => signal.removeEventListener('abort', abort)
  }

  private begin(): void {
    this.started = true
    this.stopWatching()
  }

  private settle(turn: TurnSettled<T>): void {
    if (this.settled !== undefined) return
    this.settled = { ok: true, turn }
    this.endRun()
  }

  private settleFailed(error: unknown): void {
    if (this.settled !== undefined) return
    this.settled = { ok: false, error }
    this.endRun()
  }

  async atlasResult(): Promise<AtlasTurnOutcome<T>> {
    await this.whenRunEnds
    const settled = this.settled
    if (settled === undefined) throw new Error('the Atlas turn never started')
    if (!settled.ok) throw settled.error
    if (!settled.turn.ok) throw settled.turn.error
    return settled.turn.outcome
  }

  async doGenerate(options: LanguageModelV4CallOptions): Promise<LanguageModelV4GenerateResult> {
    const parts: LanguageModelV4StreamPart[] = []
    this.begin()
    try {
      const turn = await runAtlasTurn<T>({
        agent: this.agent,
        call: this.call,
        signal: options.abortSignal,
        emit: (part) => parts.push(part),
        redact: this.agent.redact,
      })
      this.settle(turn)
      return {
        content: contentOf(parts),
        finishReason: turn.finishReason,
        usage: turn.usage,
        warnings: [],
      }
    } catch (error) {
      this.settleFailed(error)
      throw error
    }
  }

  async doStream(options: LanguageModelV4CallOptions): Promise<LanguageModelV4StreamResult> {
    const agent = this.agent
    const call = this.call
    const stream = new ReadableStream<LanguageModelV4StreamPart>({
      start: async (controller) => {
        const emit: TurnSink = (part) => controller.enqueue(part)
        this.begin()
        try {
          const turn = await runAtlasTurn<T>({
            agent,
            call,
            signal: options.abortSignal,
            emit,
            redact: agent.redact,
          })
          this.settle(turn)
          controller.enqueue({
            type: 'finish',
            finishReason: turn.finishReason,
            usage: turn.usage,
          })
        } catch (error) {
          this.settleFailed(error)
          controller.enqueue({ type: 'error', error })
        } finally {
          controller.close()
        }
      },
    })
    return { stream }
  }
}
