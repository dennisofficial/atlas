import { EPinnedKey, EPinnedSlot, EStage } from '@dltech/atlas-core'
import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import { readResource, type PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { memoryIndexResource } from './index-block'

export const memoryIndexHook = (ctx: Pick<PluginPodContext, 'view'>): RegisteredBeforeTurn => ({
  name: 'memory-index',
  order: { stage: EStage.Observe, nudge: 0 },
  awaited: true,
  run: async () => {
    const snapshot = readResource({ ctx, resource: memoryIndexResource })
    if (snapshot === undefined) return {}
    return {
      drafts: [
        {
          type: 'context-loaded',
          slot: EPinnedSlot.MemoryIndex,
          key: EPinnedKey.MemoryIndex,
          content: snapshot.text,
        },
      ],
    }
  },
})
