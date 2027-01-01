import { resolve } from 'node:path'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext, PodBot } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { publishBranch } from './publish-branch'

const inputSchema = z.object({
  directory: z
    .string()
    .min(1)
    .optional()
    .describe('The checkout to publish. Omit it for the project directory.'),
})

const description = [
  'Publish the current branch to origin as the Atlas bot, so its commits show as Verified. In this session, use it in place of `git push`.',
  'It creates each unpublished commit again through GitHub with the same files, message and parents, moves the branch on origin forward only, and points the local branch at the published commits. Their SHAs change. Uncommitted changes stay as they are.',
  'Commit with git first. It never overwrites a branch that has commits HEAD does not have: merge them and call it again.',
].join(' ')

export class PublishBranchTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'publish_branch'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  private readonly ctx: Pick<PluginPodContext, 'call'>
  private readonly bot: PodBot

  constructor(args: { call: PluginPodContext['call']; bot: PodBot }) {
    super()
    this.ctx = { call: args.call }
    this.bot = args.bot
  }

  protected async run({
    input,
    signal,
    projectDirectory,
    idempotencyKey,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const outcome = await publishBranch({
      ctx: this.ctx,
      bot: this.bot,
      cwd: resolve(projectDirectory, input.directory ?? '.'),
      signal,
      attempt: idempotencyKey,
    })
    if (!outcome.ok) return { ok: false, reason: outcome.reason }
    const { repo, branch, head, commits, text } = outcome
    return { ok: true, output: { repo, branch, head, commits }, modelText: text }
  }
}
