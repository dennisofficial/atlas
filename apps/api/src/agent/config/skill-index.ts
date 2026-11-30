import type { Db } from '@dltech/atlas-db'

import type { SkillIndexEntry, SkillScope } from './agent-host-config'

const SCOPE_ORDER: readonly SkillScope[] = ['user', 'group', 'project']

const ROW_SHAPE = { scope: 'pg/text@1', name: 'pg/text@1', description: 'pg/text@1' } as const

const rankOf = (scope: SkillScope): number => SCOPE_ORDER.indexOf(scope)

const byNameThenScope = (left: SkillIndexEntry, right: SkillIndexEntry): number => {
  if (left.name !== right.name) return left.name < right.name ? -1 : 1
  return rankOf(left.scope) - rankOf(right.scope)
}

const userOnlyStatementOf = (args: { db: Db; userId: string }) =>
  args.db.raw.sql`
    SELECT 'user' AS "scope", "name", "description"
      FROM "Skill"
     WHERE "userId" = ${args.userId}`
    .returnsRow(ROW_SHAPE)
    .build()

const scopedStatementOf = (args: { db: Db; userId: string; projectId: string }) =>
  args.db.raw.sql`
    SELECT 'user' AS "scope", "name", "description"
      FROM "Skill"
     WHERE "userId" = ${args.userId}
    UNION ALL
    SELECT 'group' AS "scope", "name", "description"
      FROM "Skill"
     WHERE "groupId" = (SELECT "groupId" FROM "Project" WHERE "id" = ${args.projectId})
    UNION ALL
    SELECT 'project' AS "scope", "name", "description"
      FROM "Skill"
     WHERE "projectId" = ${args.projectId}`
    .returnsRow(ROW_SHAPE)
    .build()

const isScope = (value: string): value is SkillScope => SCOPE_ORDER.some((scope) => scope === value)

export const skillIndexOf = async (args: {
  db: Db
  userId: string
  projectId: string | null
}): Promise<SkillIndexEntry[]> => {
  const rows = await args.db.query(
    args.projectId === null
      ? userOnlyStatementOf({ db: args.db, userId: args.userId })
      : scopedStatementOf({ db: args.db, userId: args.userId, projectId: args.projectId }),
  )
  const entries: SkillIndexEntry[] = []
  for (const row of rows) {
    if (isScope(row.scope)) {
      entries.push({ name: row.name, description: row.description, scope: row.scope })
    }
  }
  return entries.sort(byNameThenScope)
}
