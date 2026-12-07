import { rawSql } from '@prisma/orm-postgres/migration';

export const backfillSidebarPositions = rawSql({
  id: 'data.project-sidebar-position-backfill',
  label: "Number each owner's projects by creation time, oldest first",
  operationClass: 'data',
  target: {
    id: 'table.Project',
    details: { schema: 'public', objectType: 'table' as const, name: 'Project' },
  },
  precheck: [],
  execute: [
    {
      description: 'Set sidebarPosition to the row number of the project within its owner',
      sql: `
UPDATE "public"."Project" AS p
SET "sidebarPosition" = ranked.position
FROM (
  SELECT id, (row_number() OVER (PARTITION BY "ownerUserId" ORDER BY "createdAt" ASC, id ASC) - 1)::int4 AS position
  FROM "public"."Project"
) AS ranked
WHERE p.id = ranked.id;`,
    },
  ],
  postcheck: [],
});
