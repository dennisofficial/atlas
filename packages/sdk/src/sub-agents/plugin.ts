import { EStage, type HookRegistrations } from '@dltech/atlas-core'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import type { SdkPodContext } from '../plugins'
import { SubAgentRuns } from './runner'
import { agentSpawnTool } from './spawn-tool'
import type { SubAgentsPluginOptions } from './types'

export type SubAgentsPlugin = Plugin & { close(): Promise<void> }

export const subAgentsPlugin = (options: SubAgentsPluginOptions): SubAgentsPlugin => {
  const runsByContext = new WeakMap<SdkPodContext, SubAgentRuns>()
  const activeRuns = new Set<SubAgentRuns>()
  let closed = false

  const runsOf = (ctx: SdkPodContext): SubAgentRuns => {
    const existing = runsByContext.get(ctx)
    if (existing !== undefined) return existing
    if (ctx.deliver === undefined) throw new Error('Sub-agents require an SDK agent')
    if (ctx.deliverIntoRunning === undefined) throw new Error('Sub-agents require an SDK agent')
    const deliver = ctx.deliver
    const deliverIntoRunning = ctx.deliverIntoRunning
    let runs: SubAgentRuns
    runs = new SubAgentRuns({
      options,
      deliver,
      deliverIntoRunning,
      closed: () => closed,
      activate: () => activeRuns.add(runs),
      deactivate: () => activeRuns.delete(runs),
    })
    runsByContext.set(ctx, runs)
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
      closed = true
      await Promise.all([...activeRuns].map((runs) => runs.close()))
    },
  }
}
