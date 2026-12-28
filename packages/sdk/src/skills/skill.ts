import { isAbsolute, resolve } from 'node:path'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { expandSkillBody, skillBodyOf } from '@dltech/atlas-plugin-skills/core'
import { z } from 'zod'

import { isPathInside } from '../path-inside'
import { workspaceEntry } from '../workspace-files'
import { discoverSkills, skillRootsOf, type SkillEntry } from './discovery'
import { filesOf, type SkillsPluginOptions } from './options'

const inputSchema = z.strictObject({
  name: z.string().min(1),
  arguments: z.string().optional(),
  path: z.string().min(1).optional(),
})

const description = [
  'Load a skill: a packaged set of instructions for one kind of work, which becomes your procedure for it.',
  'Call it whenever a skill listed in your system prompt covers the task in front of you, before you plan an approach of your own. The packaged instructions know things about this project directory that you cannot infer.',
  'Pass name exactly as the listing spells it, and arguments only when the task has a subject the skill should be pointed at. Most skills need none.',
  'Pass path to read one file a skill bundles: the path is relative to the skill\u2019s own directory.',
].join(' ')

const availableReasonOf = (skills: readonly SkillEntry[]): string => {
  const names = skills.filter((skill) => skill.modelInvocable).map((skill) => skill.name)
  return names.length === 0
    ? ', and none is available to you'
    : `; the skills available are ${names.join(', ')}`
}

const noteOf = (skill: SkillEntry): string =>
  skill.directory === null
    ? `The ${skill.name} skill has no directory in this session, so it bundles no files.`
    : [
        `The ${skill.name} skill is installed at ${skill.directory}.`,
        'Every relative path below names a file inside that directory, and this tool reads one when you pass it as path.',
      ].join(' ')

const bodyOf = (args: { skill: SkillEntry; text: string; argumentText: string }): string => {
  const body = expandSkillBody({
    body: skillBodyOf(args.text),
    argumentText: args.argumentText,
  })
  const note = noteOf(args.skill)
  return `${note}\n\n${body}`
}

const bundledTargetOf = (args: { directory: string; path: string }): string | undefined => {
  if (isAbsolute(args.path)) return undefined
  const directory = resolve(args.directory)
  const target = resolve(directory, args.path)
  return isPathInside({ root: directory, path: target }) ? target : undefined
}

export class SkillTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'skill'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly options: SkillsPluginOptions) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const files = filesOf(this.options)
    const roots = skillRootsOf({
      directories: this.options.directories,
      projectDirectory,
    })
    const skills = await discoverSkills({ roots, files })
    const requested = input.name.trim().toLowerCase()
    const skill = skills.find((candidate) => candidate.name === requested)
    if (skill === undefined)
      return { ok: false, reason: `no skill is named ${requested}${availableReasonOf(skills)}` }
    if (!skill.modelInvocable)
      return {
        ok: false,
        reason: `the ${skill.name} skill sets disable-model-invocation, so only the operator can load it`,
      }

    return input.path === undefined
      ? await this.loadBody({ skill, argumentText: input.arguments?.trim() ?? '' })
      : await this.readBundledFile({ skill, path: input.path })
  }

  private async loadBody(args: { skill: SkillEntry; argumentText: string }): Promise<ToolOutcome> {
    let text: string
    try {
      text = await filesOf(this.options).readText(args.skill.entryPath)
    } catch {
      return { ok: false, reason: `the ${args.skill.name} skill's text could not be read` }
    }

    const body = bodyOf({ skill: args.skill, text, argumentText: args.argumentText })
    return {
      ok: true,
      output: {
        name: args.skill.name,
        directory: args.skill.directory,
        path: args.skill.entryPath,
        text: body,
        argumentText: args.argumentText,
      },
      modelText: body,
    }
  }

  private async readBundledFile(args: { skill: SkillEntry; path: string }): Promise<ToolOutcome> {
    if (args.skill.directory === null)
      return {
        ok: false,
        reason: `the ${args.skill.name} skill has no directory in this session, so it bundles no files`,
      }

    const target = bundledTargetOf({ directory: args.skill.directory, path: args.path })
    if (target === undefined)
      return {
        ok: false,
        reason: `"${args.path}" is not a path inside the ${args.skill.name} skill`,
      }

    const files = filesOf(this.options)
    const found = await workspaceEntry({
      files,
      root: resolve(args.skill.directory),
      path: target,
    })
    if (found?.kind !== 'file')
      return {
        ok: false,
        reason: `the ${args.skill.name} skill bundles no readable file at "${args.path}"`,
      }

    try {
      const text = await files.readText(target)
      return {
        ok: true,
        output: { name: args.skill.name, path: args.path, text },
        modelText: text,
      }
    } catch {
      return {
        ok: false,
        reason: `the ${args.skill.name} skill bundles no readable file at "${args.path}"`,
      }
    }
  }
}
