import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import { EPinnedKey, EPinnedSlot, EStage } from '@dltech/atlas-core'

import { todayLineOf } from './local-day'

export const todayHook = (args: { now?: () => Date } = {}): RegisteredBeforeTurn => ({
  name: 'environment-today',
  awaited: true,
  order: { stage: EStage.Observe, nudge: 0 },
  run: async () => {
    const line = todayLineOf((args.now?.() ?? new Date()).toISOString())
    if (line === '') return {}
    return {
      drafts: [
        {
          type: 'context-loaded',
          slot: EPinnedSlot.Environment,
          key: EPinnedKey.Today,
          content: line,
        },
      ],
    }
  },
})
