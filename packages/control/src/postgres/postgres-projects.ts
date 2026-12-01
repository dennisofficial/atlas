import type { Tx } from '@dltech/atlas-db'

export const ownedProjectsIn = async (params: {
  tx: Tx
  userId: string
}): Promise<ReadonlyMap<string, string>> => {
  const rows = await params.tx.orm.public.Project.select('id', 'name')
    .where({ ownerUserId: params.userId })
    .all()
  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name))
  return new Map(sorted.map((row) => [row.id, row.name]))
}

export const projectOwnerIn = async (params: {
  tx: Tx
  projectId: string
}): Promise<string | undefined> => {
  const row = await params.tx.orm.public.Project.select('ownerUserId').first({
    id: params.projectId,
  })
  return row?.ownerUserId ?? undefined
}
