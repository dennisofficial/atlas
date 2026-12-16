import { nestPeers, type PeerTreeNode } from '@dltech/atlas-core'

export const NO_PROJECT_KEY = '__no-project__'
export const NO_PROJECT_NAME = 'No project'

export type SidebarSessionRow = {
  sessionId: string
  projectId: string | null
  createdAt: string
  pinnedAt?: string | null | undefined
  archivedAt?: string | null | undefined
  spawnedBy?: string | null | undefined
  nested?: boolean | undefined
}

export type SidebarGroup<Project, Row extends SidebarSessionRow> = {
  project: Project | null
  sessions: PeerTreeNode<Row>[]
}

const isSet = (stamp: string | null | undefined): boolean => stamp !== null && stamp !== undefined

const timeOf = (stamp: string): number => {
  const parsed = Date.parse(stamp)
  return Number.isNaN(parsed) ? 0 : parsed
}

export const sortSidebarSessions = <Session>(args: {
  sessions: readonly Session[]
  threadOf: (session: Session) => { createdAt: string; pinnedAt?: string | null | undefined }
}): Session[] =>
  [...args.sessions].sort((left, right) => {
    const leftThread = args.threadOf(left)
    const rightThread = args.threadOf(right)
    const pinned = Number(isSet(rightThread.pinnedAt)) - Number(isSet(leftThread.pinnedAt))
    return pinned !== 0 ? pinned : timeOf(leftThread.createdAt) - timeOf(rightThread.createdAt)
  })

const rowsByProjectOf = <Row extends SidebarSessionRow>(args: {
  projects: readonly { id: string }[]
  sessions: readonly Row[]
}): Map<string | null, Row[]> => {
  const rowsByProject = new Map<string | null, Row[]>()
  rowsByProject.set(null, [])
  for (const project of args.projects) rowsByProject.set(project.id, [])
  for (const row of args.sessions) {
    const rows = rowsByProject.get(row.projectId)
    if (rows === undefined) continue
    rows.push(row)
  }
  return rowsByProject
}

export const sidebarGroupsOf = <
  Project extends { id: string },
  Row extends SidebarSessionRow,
>(args: {
  projects: readonly Project[]
  sessions: readonly Row[]
}): SidebarGroup<Project, Row>[] => {
  const rowsByProject = rowsByProjectOf(args)
  const groupOf = (project: Project | null): SidebarGroup<Project, Row> => ({
    project,
    sessions: [
      ...nestPeers(
        sortSidebarSessions({
          sessions: rowsByProject.get(project?.id ?? null) ?? [],
          threadOf: (row) => ({ createdAt: row.createdAt }),
        }),
      ),
    ],
  })
  return [groupOf(null), ...args.projects.map((project) => groupOf(project))]
}
