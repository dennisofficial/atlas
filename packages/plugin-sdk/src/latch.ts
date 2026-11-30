import {
  firedLatchLevelIn,
  LATCH_VIEW,
  latchFactOf,
  latchStepOf,
  type LatchViewState,
} from '@dltech/atlas-core'

import type { PluginPodContext } from './slots'

export const crossLatch = async (args: {
  ctx: Pick<PluginPodContext, 'append' | 'view'>
  name: string
  level: number
  mayFire: boolean
}): Promise<boolean> => {
  const fired = firedLatchLevelIn({
    state: args.ctx.view<LatchViewState>(LATCH_VIEW),
    name: args.name,
  })
  const step = latchStepOf({ fired, level: args.level, mayFire: args.mayFire })
  if (step.record !== undefined) {
    await args.ctx.append([latchFactOf({ name: args.name, level: step.record })])
  }
  return step.fire
}
