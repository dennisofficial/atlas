import type { RegisteredBeforeTurn } from '@dltech/atlas-agent'
import { EContextSlot, EPinnedKey, EStage } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { SKILL_LISTING_BUDGET_CHARS } from '../core'
import { catalogueOf } from './catalogue-source'
import { skillListingOf } from './listing'
import type { SkillsPodOptions } from './resources'

type Ctx = PluginPodContext

const ORDER = { stage: EStage.Observe, nudge: 0 }

export const skillsListingHook = (args: {
  ctx: Ctx
  options: SkillsPodOptions
}): RegisteredBeforeTurn => ({
  name: 'skills-listing',
  order: ORDER,
  awaited: true,
  run: async () => {
    const catalogue = await catalogueOf({ ctx: args.ctx, options: args.options })
    if (catalogue === null) return {}
    return {
      drafts: [
        {
          type: 'context-loaded',
          slot: EContextSlot.SkillListing,
          key: EPinnedKey.SkillListing,
          content: skillListingOf({ catalogue, budgetChars: SKILL_LISTING_BUDGET_CHARS }),
        },
      ],
    }
  },
})
