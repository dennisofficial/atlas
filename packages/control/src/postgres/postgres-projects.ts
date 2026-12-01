import type { Tx } from '@dltech/atlas-db'

export const projectNamesIn = async (params: {
  tx: Tx
  projectIds: readonly string[]
}): Promise<ReadonlyMap<string, string>> => {
  if (params.projectIds.length === 0) return new Map()
  const rows = await params.tx.orm.public.Project.select('id', 'name')
    .where((project) => project.id.in([...params.projectIds]))
    .all()
  return new Map(rows.map((row) => [row.id, row.name]))
}
