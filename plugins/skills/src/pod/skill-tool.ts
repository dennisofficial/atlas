import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { skillPathOf } from '../core'
import { catalogueOf } from './catalogue-source'
import type { SkillsPodOptions } from './resources'
import {
  entryPathOf,
  isFlatRepoSkill,
  loadSkillBodyOf,
  SKILLS_UNREADABLE_REASON,
  unknownReason,
} from './skill-body'
import { skillFileOf } from './skill-file'
import { skillFileOutcomeOf } from './skill-file-outcome'
import type { CatalogueSkill } from './types'

const inputSchema = z.strictObject({
  name: z.string().min(1),
  arguments: z.string().optional(),
  path: z.string().min(1).optional(),
  offset: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
})

const description = [
  'Load a skill: a packaged set of instructions for one kind of work, which becomes your procedure for it.',
  'Call it whenever a skill listed in your system prompt covers the task in front of you, before you plan an approach of your own. The packaged instructions know things about this project directory that you cannot infer.',
  'Pass name exactly as the listing spells it, and arguments only when the task has a subject the skill should be pointed at. Most skills need none.',
  'Pass path to read one file a skill bundles: the path is relative to the skill root. A link inside a nested file is relative to that file, so resolve it from there to a path from the skill root.',
  'A PNG, JPEG, GIF or WebP file comes back as a picture you can look at when it is small enough to send. Pass offset to start at a given 1-based line and limit to cap how many lines come back from a long text file.',
].join(' ')

export class SkillTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'skill'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    private readonly ctx: PluginPodContext,
    private readonly options: SkillsPodOptions,
  ) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const catalogue = await catalogueOf({
      ctx: this.ctx,
      options: this.options,
      directory: projectDirectory,
    })
    if (catalogue === null) return { ok: false, reason: SKILLS_UNREADABLE_REASON }

    const requested = input.name.trim().toLowerCase()
    const found = catalogue.skills.find((skill) => skill.name === requested)
    if (found === undefined) return { ok: false, reason: unknownReason({ requested, catalogue }) }

    if (!found.modelInvocable)
      return {
        ok: false,
        reason: `the ${found.name} skill sets disable-model-invocation, so only the operator can load it`,
      }

    if (input.path !== undefined)
      return await this.readFile({
        skill: found,
        path: input.path,
        offset: input.offset,
        limit: input.limit,
      })
    return await this.loadBody({ skill: found, arguments: input.arguments })
  }

  private async readFile(args: {
    skill: CatalogueSkill
    path: string
    offset?: number | undefined
    limit?: number | undefined
  }): Promise<ToolOutcome> {
    const inside = skillPathOf(args.path)
    if (!inside.ok)
      return {
        ok: false,
        reason: `"${args.path}" is not a path inside the ${args.skill.name} skill: ${inside.reason}`,
      }

    if (isFlatRepoSkill(args.skill))
      return {
        ok: false,
        reason: `the ${args.skill.name} skill is a single file rather than a directory, so it bundles no other file to read`,
      }

    const read = await skillFileOf({
      ctx: this.ctx,
      cloud: this.options.cloud(this.ctx),
      skill: args.skill,
      path: inside.path,
    })
    if (!read.ok) return { ok: false, reason: read.reason }

    return skillFileOutcomeOf({
      name: args.skill.name,
      path: inside.path,
      file: read.file,
      offset: args.offset,
      limit: args.limit,
    })
  }

  private async loadBody(args: {
    skill: CatalogueSkill
    arguments: string | undefined
  }): Promise<ToolOutcome> {
    const argumentText = args.arguments?.trim() ?? ''
    const loaded = await loadSkillBodyOf({
      ctx: this.ctx,
      options: this.options,
      skill: args.skill,
      argumentText,
    })
    if (!loaded.ok) return { ok: false, reason: loaded.reason }

    const { body, note, revision, hash } = loaded.loaded
    return {
      ok: true,
      output: {
        name: args.skill.name,
        directory: args.skill.directory,
        path: entryPathOf(args.skill),
        text: body,
        argumentText,
        revision,
        hash,
      },
      modelText: note === '' ? body : `${note}\n\n${body}`,
    }
  }
}
