import type { LanguageModelV4 } from '@ai-sdk/provider'

import {
  EFailover,
  ModelPort,
  type FailoverArgs,
  type FailoverResult,
  type ModelTraits,
} from '@dltech/atlas-core'

import { createAiSdkModelPort } from '@dltech/atlas-model-runtime/ai-sdk-model'

import { isModelPort } from './model-answer'
import type { ModelAnswer } from './types'

export class SwitchableModelPort extends ModelPort {
  private readonly aiSdkCache = new WeakMap<LanguageModelV4, ModelPort>()
  private current: ModelPort | undefined

  constructor(private readonly source: () => ModelAnswer | Promise<ModelAnswer>) {
    super()
  }

  async resolve(): Promise<ModelPort> {
    const answer = await this.source()
    if (isModelPort(answer)) {
      this.current = answer
      return answer
    }
    const port = this.aiSdkPort(answer)
    this.current = port
    return port
  }

  private aiSdkPort(model: LanguageModelV4): ModelPort {
    const cached = this.aiSdkCache.get(model)
    if (cached !== undefined) return cached
    const port = createAiSdkModelPort(model)
    this.aiSdkCache.set(model, port)
    return port
  }

  override get identity() {
    if (this.current === undefined) throw new Error('the model has not been resolved yet')
    return this.current.identity
  }

  override traits(): ModelTraits {
    return this.current?.traits?.() ?? {}
  }

  override failover(args: FailoverArgs): Promise<FailoverResult> {
    return this.current?.failover?.(args) ?? Promise.resolve({ type: EFailover.None })
  }

  override async step(args: Parameters<ModelPort['step']>[0]): ReturnType<ModelPort['step']> {
    const port = await this.resolve()
    return port.step(args)
  }
}
