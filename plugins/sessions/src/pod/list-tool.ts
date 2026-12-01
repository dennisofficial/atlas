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
import { rosterLinesOf } from './roster-lines'

const inputSchema = z.strictObject({
  allProjects: z
    .boolean()
    .optional()
    .describe(
      'List the sessions of every project, grouped by project. Default: this project only.',
    ),
  includeArchived: z
    .boolean()
    .optional()
    .describe('List archived sessions too. Default: live sessions only.'),
})

const description = [
  'List the operator’s sessions in the project of this session, newest first, with the current one',
  'marked. Set allProjects to list the sessions of every project, grouped by project. Do that only',
  'when the work needs a session outside this project. Archived sessions are left out unless',
  'includeArchived is set. Each one is an independent session with its',
  'own sandbox, branch and threads. Each line names the id, the title, whether the session is',
  'working, idle, failed or archived, and whether it is this session. A teammate is indented under',
  'the session that spawned it, the same tree as the sidebar. A session outside that tree names its',
  'spawner ("teammate of" or "spawned by").',
].join(' ')

export class ListSessionsTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'list_sessions'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  readonly deferred = true
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run(args: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const allProjects = args.input.allProjects === true
    const includeArchived = args.input.includeArchived === true
    try {
      const roster = await this.ctx.sessions.list({ allProjects, includeArchived })
      return {
        ok: true,
        output: { project: roster.project, sessions: roster.sessions },
        modelText: rosterLinesOf({ roster, allProjects, includeArchived }).join('\n'),
      }
    } catch (error) {
      return sessionsRefusal(error)
    }
  }
}
