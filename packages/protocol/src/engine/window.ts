import type { ECallState, SteppedCalls } from '@dltech/atlas-core'

const NO_JOURNALED: ReadonlySet<string> = new Set()

export type CallWindow = {
  bootId: string
  epoch: number
  states: ReadonlyMap<string, ECallState>
}

export const windowOf = (args: CallWindow & { key?: string | undefined }): SteppedCalls => {
  const known = args.key === undefined ? undefined : args.states.get(args.key)
  return {
    bootId: args.bootId,
    epoch: args.epoch,
    calls: args.key === undefined || known === undefined ? {} : { [args.key]: known },
    journaled: NO_JOURNALED,
  }
}
