import type { Db } from '@dltech/atlas-db'

import type { AccessGrantRow, AccessRows } from './access-rows'

enum EAccessKind {
  Group = 'group',
  UserGrant = 'user-grant',
  GroupGrant = 'group-grant',
  ProjectGrant = 'project-grant',
  UserSecret = 'user-secret',
  GroupSecret = 'group-secret',
  ProjectSecret = 'project-secret',
  UserFile = 'user-file',
  GroupFile = 'group-file',
  ProjectFile = 'project-file',
}

type AccessLine = { kind: string; first: string; second: string; third: string | null }

const LINE_SHAPE = {
  kind: 'pg/text@1',
  first: 'pg/text@1',
  second: 'pg/text@1',
  third: { codecId: 'pg/text@1', nullable: true },
} as const

const NO_PROJECT = ''

export const accessStatementOf = (args: { db: Db; userId: string; projectId: string | null }) => {
  const projectId = args.projectId ?? NO_PROJECT
  return args.db.raw.sql`
    WITH "owning" AS (SELECT "groupId" AS "id" FROM "Project" WHERE "id" = ${projectId})
    SELECT "kind", "first", "second", "third" FROM (
      SELECT ${EAccessKind.Group} AS "kind", "id" AS "first", "name" AS "second",
             NULL::text AS "third", "name" AS "sort"
        FROM "ProjectGroup" WHERE "id" = (SELECT "id" FROM "owning")
      UNION ALL
      SELECT ${EAccessKind.UserGrant}, "id", "name", "instruction", "name"
        FROM "UserAccessGrant" WHERE "userId" = ${args.userId}
      UNION ALL
      SELECT ${EAccessKind.GroupGrant}, "id", "name", "instruction", "name"
        FROM "GroupAccessGrant" WHERE "groupId" = (SELECT "id" FROM "owning")
      UNION ALL
      SELECT ${EAccessKind.ProjectGrant}, "id", "name", "instruction", "name"
        FROM "ProjectAccessGrant" WHERE "projectId" = ${projectId}
      UNION ALL
      SELECT ${EAccessKind.UserSecret}, "name", "grantId", NULL::text, "name"
        FROM "SecretEntry" WHERE "userId" = ${args.userId}
      UNION ALL
      SELECT ${EAccessKind.GroupSecret}, "name", "grantId", NULL::text, "name"
        FROM "GroupSecret" WHERE "groupId" = (SELECT "id" FROM "owning")
      UNION ALL
      SELECT ${EAccessKind.ProjectSecret}, "name", "grantId", NULL::text, "name"
        FROM "ProjectSecret" WHERE "projectId" = ${projectId}
      UNION ALL
      SELECT ${EAccessKind.UserFile}, "path", "grantId", NULL::text, "path"
        FROM "UserFileMount" WHERE "userId" = ${args.userId}
      UNION ALL
      SELECT ${EAccessKind.GroupFile}, "path", "grantId", NULL::text, "path"
        FROM "GroupFileMount" WHERE "groupId" = (SELECT "id" FROM "owning")
      UNION ALL
      SELECT ${EAccessKind.ProjectFile}, "path", "grantId", NULL::text, "path"
        FROM "ProjectFileMount" WHERE "projectId" = ${projectId}
    ) AS "lines"
    ORDER BY "kind", "sort"`
    .returnsRow(LINE_SHAPE)
    .build()
}

const grantOf = (line: AccessLine): AccessGrantRow => ({
  id: line.first,
  name: line.second,
  instruction: line.third ?? '',
})

const secretOf = (line: AccessLine) => ({ name: line.first, grantId: line.second })

const fileOf = (line: AccessLine) => ({ path: line.first, grantId: line.second })

const ofKind = (lines: readonly AccessLine[], kind: EAccessKind): AccessLine[] =>
  lines.filter((line) => line.kind === kind)

export const accessRowsOf = (lines: readonly AccessLine[]): AccessRows => {
  const group = ofKind(lines, EAccessKind.Group)[0]
  return {
    group: group === undefined ? null : { id: group.first, name: group.second },
    userGrants: ofKind(lines, EAccessKind.UserGrant).map(grantOf),
    groupGrants: ofKind(lines, EAccessKind.GroupGrant).map(grantOf),
    projectGrants: ofKind(lines, EAccessKind.ProjectGrant).map(grantOf),
    userSecrets: ofKind(lines, EAccessKind.UserSecret).map(secretOf),
    groupSecrets: ofKind(lines, EAccessKind.GroupSecret).map(secretOf),
    projectSecrets: ofKind(lines, EAccessKind.ProjectSecret).map(secretOf),
    userFiles: ofKind(lines, EAccessKind.UserFile).map(fileOf),
    groupFiles: ofKind(lines, EAccessKind.GroupFile).map(fileOf),
    projectFiles: ofKind(lines, EAccessKind.ProjectFile).map(fileOf),
  }
}
