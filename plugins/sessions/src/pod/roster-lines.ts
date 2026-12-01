import { nestPeers, type PeerTreeNode } from '@dltech/atlas-core'
import type { SessionBrief, SessionProject, SessionRoster } from '@dltech/atlas-plugin-sdk'

import { statusOf } from './brief-lines'

const ALL_PROJECTS_HINT = 'Pass allProjects: true to list the sessions of every project.'
const ARCHIVED_HINT = 'Pass includeArchived: true to list archived sessions too.'
const INDENT = '  '

const labelOf = (project: SessionProject): string => project.name ?? project.projectId

const provenanceOf = (args: { brief: SessionBrief; underSpawner: boolean }): string => {
  const spawner = args.brief.spawnedBy
  if (spawner === null || args.underSpawner) return ''
  return args.brief.nested ? `  teammate of ${spawner}` : `  spawned by ${spawner}`
}

const rosterLineOf = (args: { brief: SessionBrief; underSpawner: boolean }): string => {
  const title = args.brief.title ?? 'untitled'
  const current = args.brief.current ? '  current' : ''
  return `${args.brief.sessionId}  ${title}  ${statusOf(args.brief)}${provenanceOf(args)}${current}`
}

const treeLinesOf = (args: { node: PeerTreeNode<SessionBrief>; depth: number }): string[] => [
  `${INDENT.repeat(args.depth)}${args.depth === 0 ? '' : '└ '}${rosterLineOf({ brief: args.node, underSpawner: args.depth > 0 })}`,
  ...args.node.children.flatMap((child) => treeLinesOf({ node: child, depth: args.depth + 1 })),
]

const nestedLinesOf = (briefs: readonly SessionBrief[]): string[] =>
  nestPeers(briefs).flatMap((node) => treeLinesOf({ node, depth: 0 }))

const groupHeadingOf = (args: {
  project: SessionProject | null
  current: SessionProject | null
}): string => {
  if (args.project === null) return 'No project'
  const here = args.project.projectId === args.current?.projectId ? '  this project' : ''
  const id = args.project.name === null ? '' : ` (${args.project.projectId})`
  return `Project ${labelOf(args.project)}${id}${here}`
}

const emptyProjectLinesOf = (roster: SessionRoster): string[] => {
  const listed = new Set(roster.sessions.map((brief) => brief.project?.projectId ?? null))
  return roster.projects
    .filter((project) => !listed.has(project.projectId))
    .flatMap((project) => ['', groupHeadingOf({ project, current: roster.project }), 'no sessions'])
}

const groupedLinesOf = (roster: SessionRoster): string[] => {
  const empty = emptyProjectLinesOf(roster)
  if (roster.sessions.length === 0 && empty.length === 0) return ['The operator has no sessions.']
  const groups = new Map<string | null, SessionBrief[]>()
  for (const brief of roster.sessions) {
    const key = brief.project?.projectId ?? null
    groups.set(key, [...(groups.get(key) ?? []), brief])
  }
  const sections = [...groups.values()].map((briefs) => [
    '',
    groupHeadingOf({ project: briefs[0]?.project ?? null, current: roster.project }),
    ...nestedLinesOf(briefs),
  ])
  return [
    'Sessions of every project, newest first, grouped by project, teammates under their spawner:',
    ...sections.flat(),
    ...empty,
  ]
}

const projectLinesOf = (args: { roster: SessionRoster; project: SessionProject }): string[] => {
  const label = labelOf(args.project)
  const lines =
    args.roster.sessions.length === 0
      ? [`Project ${label} has no sessions.`]
      : [
          `Sessions of project ${label}, newest first, teammates under their spawner:`,
          ...nestedLinesOf(args.roster.sessions),
        ]
  return lines
}

const listedLinesOf = (args: { roster: SessionRoster; allProjects: boolean }): string[] => {
  const project = args.roster.project
  if (args.allProjects || project === null) return groupedLinesOf(args.roster)
  return projectLinesOf({ roster: args.roster, project })
}

export const rosterLinesOf = (args: {
  roster: SessionRoster
  allProjects: boolean
  includeArchived: boolean
}): string[] => {
  const grouped = args.allProjects || args.roster.project === null
  const hints = [
    ...(grouped ? [] : [ALL_PROJECTS_HINT]),
    ...(args.includeArchived ? [] : [ARCHIVED_HINT]),
  ]
  const lines = listedLinesOf(args)
  return hints.length === 0 ? lines : [...lines, '', ...hints]
}
