import {
  EFailover,
  ModelPort,
  type ChunkFilter,
  type FailoverArgs,
  type FailoverResult,
  type ModelStepResult,
  type ModelTraits,
} from '@dltech/atlas-core'

import type { FirstTokenClock } from './first-token'

const clockedFilter =
  ({ clock, inner }: { clock: FirstTokenClock; inner: ChunkFilter | undefined }): ChunkFilter =>
  (chunk) => {
    clock.firstChunk()
    return inner === undefined ? chunk : inner(chunk)
  }

/** Feeds the turn's first-token clock from the first chunk of the turn's first model call. */
export class FirstTokenModel extends ModelPort {
  private readonly inner: ModelPort
  private readonly clock: FirstTokenClock

  constructor(args: { inner: ModelPort; clock: FirstTokenClock }) {
    super()
    this.inner = args.inner
    this.clock = args.clock
  }

  get identity(): ModelPort['identity'] {
    return this.inner.identity
  }

  override traits(): ModelTraits {
    return this.inner.traits?.() ?? {}
  }

  override failover(args: FailoverArgs): Promise<FailoverResult> {
    return this.inner.failover?.(args) ?? Promise.resolve({ type: EFailover.None })
  }

  step(args: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> {
    if (!this.clock.claimsFirstCall()) return this.inner.step(args)
    return this.inner.step({
      ...args,
      onChunk: clockedFilter({ clock: this.clock, inner: args.onChunk }),
    })
  }
}
