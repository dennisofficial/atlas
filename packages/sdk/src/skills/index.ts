import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import { SkillCatalogueFragment, type SkillCatalogueState } from './catalogue'
import { skillsListingHook } from './hooks'
import type { SkillsPluginOptions } from './options'
import { SkillTool } from './skill'

export type { SkillsPluginOptions } from './options'

export const skillsPlugin = (options: SkillsPluginOptions = {}): Plugin => {
  const state: SkillCatalogueState = { listings: new Map() }
  return defineSdkPlugin({
    name: 'skills',
    tools: () => [new SkillTool(options)],
    hooks: () => ({ beforeTurn: [skillsListingHook({ options, state })] }),
    prompts: [new SkillCatalogueFragment(state)],
  })
}
