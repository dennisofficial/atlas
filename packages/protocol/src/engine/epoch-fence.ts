import { ECallError, stepCalls, type SteppedCalls } from '@dltech/atlas-core'

import type { EpochKeep } from './connection'
import { staleEpoch, type LedgerOutcome } from './outcomes'

export class EpochFence {
  epoch: number
  private kept: number

  constructor(private readonly keeping: EpochKeep | undefined) {
    this.epoch = keeping?.held() ?? 0
    this.kept = this.epoch
  }

  hello(args: { epoch: number; window: SteppedCalls }): LedgerOutcome | Promise<LedgerOutcome> {
    const stepped = stepCalls({ state: args.window, input: { type: 'hello', epoch: args.epoch } })
    if (stepped.effects.errors.includes(ECallError.StaleEpoch)) return staleEpoch(args.epoch)
    this.epoch = stepped.state.epoch
    if (args.epoch <= this.kept) return { ok: true }
    const keeping = this.keeping?.keep(args.epoch)
    if (keeping === undefined) {
      this.kept = args.epoch
      return { ok: true }
    }
    return keeping.then(() => {
      this.kept = Math.max(this.kept, args.epoch)
      return this.epoch > args.epoch ? staleEpoch(args.epoch) : { ok: true }
    })
  }
}
