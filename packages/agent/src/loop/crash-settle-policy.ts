import { EToolEffect, type PendingCall } from '@dltech/atlas-core'

import { ECrashedCall } from './dispatch-recovery'

export type ToolEffectLookup = (name: string) => EToolEffect | undefined

export type CrashOwnership = (call: PendingCall) => boolean

export const crashSettlePolicyOf = (args: {
  call: PendingCall
  effectOf: ToolEffectLookup
  ownedByDaemon?: CrashOwnership | undefined
  ownedByRecordedStep?: CrashOwnership | undefined
}): ECrashedCall => {
  if (args.ownedByDaemon?.(args.call) === true) return ECrashedCall.Hold
  if (args.ownedByRecordedStep?.(args.call) === true) return ECrashedCall.Hold
  if (args.effectOf(args.call.name) === EToolEffect.Read) return ECrashedCall.Hold
  return ECrashedCall.Interrupt
}
