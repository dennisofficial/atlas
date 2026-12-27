import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { sessionsRefusal } from './outcome'

const inputSchema = z.strictObject({
  title: z.string().trim().min(1),
})

const description = [
  'Rename this session, the one you work in, on every device of the operator. Use it only when the',
  'operator asks for a new name. When the work has moved on from the name and the operator did not',
  'ask, suggest a name in your reply instead. When the operator gives the exact name, pass it as it',
  'is. Otherwise `title` is a short Title Case noun phrase of two to four words for what the session',
  'is about now, such as "Expired Cookie Crash".',
].join(' ')

export class RenameSessionTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'rename_session'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = inputSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({ input }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    try {
      await this.ctx.sessions.rename({ title: input.title })
      return {
        ok: true,
        output: { name: input.title },
        modelText: `Renamed this session to "${input.title}".`,
      }
    } catch (error) {
      return sessionsRefusal(error)
    }
  }
}
