import { type PeerRow } from '@dltech/atlas-core'

export type ProjectUnreadRow = PeerRow & { projectId: string | null }

const rootOf = <Row extends ProjectUnreadRow>(args: {
  row: Row
  byId: ReadonlyMap<string, Row>
}): Row => {
  let current = args.row
  const seen = new Set<string>([current.sessionId])
  for (;;) {
    if (current.nested === false) return current
    const spawnerId = current.spawnedBy ?? null
    if (spawnerId === null || seen.has(spawnerId)) return current
    const spawner = args.byId.get(spawnerId)
    if (spawner === undefined) return current
    if (spawner.archivedAt !== null && spawner.archivedAt !== undefined) return current
    seen.add(spawnerId)
    current = spawner
  }
}

const isArchived = (row: ProjectUnreadRow): boolean =>
  row.archivedAt !== null && row.archivedAt !== undefined

export function unreadCountsByProject<Row extends ProjectUnreadRow>(args: {
  sessions: readonly Row[]
  isUnread: (row: Row) => boolean
  isWaitingForOperator: (row: Row) => boolean
}): Map<string | null, number> {
  const byId = new Map(args.sessions.map((row) => [row.sessionId, row]))
  const counts = new Map<string | null, number>()
  for (const row of args.sessions) {
    if (isArchived(row) || !args.isUnread(row)) continue
    const root = rootOf({ row, byId })
    if (root !== row && !args.isWaitingForOperator(row)) continue
    const projectId = root.projectId
    counts.set(projectId, (counts.get(projectId) ?? 0) + 1)
  }
  return counts
}
