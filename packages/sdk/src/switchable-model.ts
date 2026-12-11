import {
  EFailover,
  ModelPort,
  type FailoverArgs,
  type FailoverResult,
  type ModelTraits,
} from '@dltech/atlas-core'

import type { ModelAuth } from './auth'
import type { ModelAnswer, ModelOptions } from './types'

const keyOf = (options: ModelOptions): string =>
  `${options.name}|${options.effort ?? ''}|${options.fast ?? ''}|${options.maxTokens ?? ''}`

const isOptions = (answer: ModelAnswer): answer is ModelOptions => !('step' in answer)

export class SwitchableModelPort extends ModelPort {
  private readonly cache = new Map<string, ModelPort>()
  private current: ModelPort | undefined
  private latest: ModelAnswer | undefined

  constructor(
    private readonly args: {
      source: () => ModelAnswer | Promise<ModelAnswer>
      build: (options: ModelOptions) => ModelPort
    },
  ) {
    super()
  }

  latestAuth(): ModelAuth | undefined {
    if (this.latest === undefined || !isOptions(this.latest)) return undefined
    return this.latest.auth
  }

  async resolve(): Promise<ModelPort> {
    const answer = await this.args.source()
    this.latest = answer
    if (!isOptions(answer)) {
      this.current = answer
      return answer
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
