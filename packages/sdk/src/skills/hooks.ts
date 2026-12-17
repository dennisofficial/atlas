import { EStage, type RegisteredBeforeTurn } from '@dltech/atlas-core'
import { resolve } from 'node:path'

import { skillListingOf, type SkillCatalogueState } from './catalogue'
import type { SkillsPluginOptions } from './options'

export const skillsListingHook = (args: {
  options: SkillsPluginOptions
  state: SkillCatalogueState
}): RegisteredBeforeTurn => ({
  name: 'skills-listing',
  order: { stage: EStage.Observe, nudge: 0 },
  awaited: true,
  run: async ({ projectDirectory }) => {
    const key = resolve(projectDirectory)
    const listing = await skillListingOf({ options: args.options, projectDirectory })
    if (listing === '') args.state.listings.delete(key)
    else args.state.listings.set(key, listing)
    return {}
  },
})
