import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import { EPinnedKey, EPinnedSlot, EStage } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { repoAgentListingOf } from './listing'
import { repoAgentTypesOf } from './resource'

type Ctx = Pick<PluginPodContext, 'view'>

const ORDER = { stage: EStage.Observe, nudge: 0 }

export const repoAgentListingHook = (args: { ctx: Ctx }): RegisteredBeforeTurn => ({
  name: 'crew-repo-agent-listing',
  order: ORDER,
  awaited: true,
  run: async () => {
    const found = repoAgentTypesOf(args.ctx)
    if (found === undefined) return {}
    return {
      drafts: [
        {
          type: 'context-loaded',
          slot: EPinnedSlot.RepoAgents,
          key: EPinnedKey.RepoAgents,
          content: repoAgentListingOf(found),
        },
      ],
    }
  },
})
