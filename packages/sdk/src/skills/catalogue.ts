import { resolve } from 'node:path'

import { PromptFragment, type PromptContext } from '@dltech/atlas-core'
import {
  renderSkillListing,
  SKILL_LISTING_BUDGET_CHARS,
  type SkillListingEntry,
} from '@dltech/atlas-plugin-skills/core'

import { discoverSkills, skillRootsOf, type SkillEntry } from './discovery'
import { filesOf, type SkillsPluginOptions } from './options'

export const SKILLS_HEADING = 'Skills available to load:'

export type SkillCatalogueState = { listings: Map<string, string> }

const listingEntryOf = (skill: SkillEntry): SkillListingEntry => ({
  name: skill.name,
  description: skill.description,
  whenToUse: skill.whenToUse,
})

export const skillListingOf = async (args: {
  options: SkillsPluginOptions
  projectDirectory: string
}): Promise<string> => {
  const files = filesOf(args.options)
  const roots = skillRootsOf({
    directories: args.options.directories,
    projectDirectory: args.projectDirectory,
  })
  const entries = (await discoverSkills({ roots, files }))
    .filter((skill) => skill.modelInvocable)
    .map(listingEntryOf)
  const rendered = renderSkillListing({
    entries,
    budgetChars: SKILL_LISTING_BUDGET_CHARS,
  }).trim()
  return rendered === '' ? '' : `${SKILLS_HEADING}\n${rendered}`
}

export class SkillCatalogueFragment extends PromptFragment {
  readonly id = 'skills'

  constructor(private readonly state: SkillCatalogueState) {
    super()
  }

  override applies(ctx: PromptContext): boolean {
    return this.listingOf(ctx) !== ''
  }

  text(ctx: PromptContext): string {
    return this.listingOf(ctx)
  }

  private listingOf(ctx: PromptContext): string {
    return this.state.listings.get(resolve(ctx.projectDirectory)) ?? ''
  }
}
