import { EDaemonAnswer } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import type { OpenShellsState } from '../core'
import { claimExec } from './daemon'

export type LostExecs = {
  ended: ReadonlySet<string>
  unsettled: ReadonlySet<string>
}

export const settleLostExecs = async (args: {
  ctx: PluginPodContext
  open: OpenShellsState
}): Promise<LostExecs> => {
  const ended = new Set<string>()
  const unsettled = new Set<string>()
  for (const { shellId, execKey } of args.open) {
    if (execKey === undefined) continue
    const answer = await args.ctx.callAnswer?.(execKey)
    if (answer === EDaemonAnswer.Done || answer === EDaemonAnswer.NeverSeen) {
      ended.add(shellId)
      continue
    }
    unsettled.add(shellId)
    if (answer === EDaemonAnswer.Running) await claimExec({ ctx: args.ctx, execKey, shellId })
  }
  return { ended, unsettled }
}
