import { EStage, type HookRegistrations } from '@dltech/atlas-core'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import type { SdkPodContext } from '../plugins'
import { SubAgentRuns } from './runner'
import { agentSpawnTool } from './spawn-tool'
import type { SubAgentsPluginOptions } from './types'

export type SubAgentsPlugin = Plugin & { close(): Promise<void> }

export const subAgentsPlugin = (options: SubAgentsPluginOptions): SubAgentsPlugin => {
  let runs: SubAgentRuns | undefined
  const runsOf = (ctx: SdkPodContext): SubAgentRuns => {
    if (runs !== undefined) return runs
    if (ctx.deliver === undefined) throw new Error('Sub-agents require an SDK agent')
    const deliver = ctx.deliver
    runs = new SubAgentRuns({
      options,
      deliver,
      parentBusy: () => ctx.busy?.() === true,
    })
    return runs
  }

  const tools = (ctx: SdkPodContext) => [
    agentSpawnTool({ runs: runsOf(ctx), events: () => ctx.events() }),
  ]

  const hooks = (ctx: SdkPodContext): HookRegistrations => ({
    beforeTurn: [
      {
        name: 'sub-agents.flush-held-endings',
        order: { stage: EStage.Observe, nudge: 0 },
        run: async () => ({ drafts: runsOf(ctx).takeHeldDrafts() }),
      },
    ],
  })

  const plugin = defineSdkPlugin({ name: 'sub-agents', tools, hooks })
  return {
    ...plugin,
    close: async () => {
      await runs?.close()
    },
  }
}
