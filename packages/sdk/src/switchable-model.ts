import type { LanguageModelV4 } from '@ai-sdk/provider'

import {
  EFailover,
  ModelPort,
  type FailoverArgs,
  type FailoverResult,
  type ModelTraits,
} from '@dltech/atlas-core'

import {
  createAiSdkModelPort,
  type CreateAgentModelArgs,
  type ModelAuth,
} from '@dltech/atlas-model-runtime'

import { isAiSdkModel, isModelOptions, isModelPort } from './model-answer'
import type { ModelAnswer } from './types'

const keyOf = (options: CreateAgentModelArgs): string =>
  `${options.name}|${options.effort ?? ''}|${options.fast ?? ''}|${options.maxTokens ?? ''}`

export class SwitchableModelPort extends ModelPort {
  private readonly cache = new Map<string, ModelPort>()
  private readonly aiSdkCache = new WeakMap<LanguageModelV4, ModelPort>()
  private current: ModelPort | undefined
  private latest: ModelAnswer | undefined

  constructor(
    private readonly args: {
      source: () => ModelAnswer | Promise<ModelAnswer>
      build: (options: CreateAgentModelArgs) => ModelPort
    },
  ) {
    super()
  }

  latestAuth(): ModelAuth | undefined {
    if (this.latest === undefined || !isModelOptions(this.latest)) return undefined
    return this.latest.auth
  }

  async resolve(): Promise<ModelPort> {
    const answer = await this.args.source()
    this.latest = answer
    if (isModelPort(answer)) {
      this.current = answer
      return answer
    }
    if (isAiSdkModel(answer)) {
      const port = this.aiSdkPort(answer)
      this.current = port
      return port
    }
    const key = keyOf(answer)
    const cached = this.cache.get(key)
    if (cached !== undefined) {
      this.current = cached
      return cached
    }
    const built = this.args.build(answer)
    this.cache.set(key, built)
    this.current = built
    return built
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
