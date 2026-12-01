import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext, SessionProject, SessionRoster } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { sessionsRefusal } from './outcome'

const inputSchema = z.strictObject({})

const description = [
  'List every project the operator owns, with its id, including a project that has no sessions.',
  'Use it to find the projectId for spawn_session when the work belongs to a project other than',
  'the one of this session.',
].join(' ')

const lineOf = (args: { project: SessionProject; current: SessionProject | null }): string => {
  const named =
    args.project.name === null
      ? args.project.projectId
      : `${args.project.projectId}  ${args.project.name}`
  const here = args.project.projectId === args.current?.projectId ? '  this project' : ''
  return `${named}${here}`
}

const projectsTextOf = (roster: SessionRoster): string => {
  if (roster.projects.length === 0) return 'The operator has no projects.'
  return [
    'The operator’s projects:',
    ...roster.projects.map((project) => lineOf({ project, current: roster.project })),
    '',
    'Pass a projectId to spawn_session to create a session in that project.',
  ].join('\n')
}

export class ListProjectsTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'list_projects'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  readonly inputSchema = inputSchema
  readonly deferred = true
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run(_args: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    try {
      const roster = await this.ctx.sessions.list({ allProjects: true, includeArchived: false })
      return {
        ok: true,
        output: { project: roster.project, projects: roster.projects },
        modelText: projectsTextOf(roster),
      }
    } catch (error) {
      return sessionsRefusal(error)
    }
  }
}
