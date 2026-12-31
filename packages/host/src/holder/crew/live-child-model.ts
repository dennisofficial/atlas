import {
  EFailover,
  ModelPort,
  type FailoverArgs,
  type FailoverResult,
  type ModelRef,
  type ModelStepResult,
  type ModelTraits,
  type ProviderIdentity,
} from '@dltech/atlas-core'

import type { RoleModelChoice } from '../ports'
import { childModelOf, type ChildModelRuntime } from './child-model'

type LiveChildModelArgs = {
  runtime: ChildModelRuntime
  choice: () => RoleModelChoice
  onFallback?: ((refs: { from: ModelRef; to: ModelRef }) => void | Promise<void>) | undefined
}

class LiveChildModel extends ModelPort {
  private choice: RoleModelChoice
  private port: ModelPort

  constructor(private readonly args: LiveChildModelArgs) {
    super()
    this.choice = args.choice()
    this.port = this.portOf(this.choice)
  }

  get identity(): ProviderIdentity {
    return this.active().identity
  }

  override traits(): ModelTraits {
    return this.active().traits?.() ?? {}
  }

  override async failover(args: FailoverArgs): Promise<FailoverResult> {
    return (await this.active().failover?.(args)) ?? { type: EFailover.None }
  }

  step(args: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> {
    return this.active().step(args)
  }

  private active(): ModelPort {
    const choice = this.args.choice()
    if (choice !== this.choice) {
      this.choice = choice
      this.port = this.portOf(choice)
    }
    return this.port
  }

  private portOf(model: RoleModelChoice): ModelPort {
    const { runtime, onFallback } = this.args
    return childModelOf({ runtime, model, ...(onFallback === undefined ? {} : { onFallback }) })
  }
}

export const liveChildModelOf = (args: LiveChildModelArgs): ModelPort => new LiveChildModel(args)
