import { rawSql } from '@prisma/orm-postgres/migration';

const label = 'Delete the repo-defined MCP servers before the owner and name unique constraints are added';

export const deleteRepoMcpServers = rawSql({
  id: 'data.delete-repo-mcp-servers',
  label,
  operationClass: 'data',
  target: { id: 'table.McpServer', details: { schema: 'public', objectType: 'table' as const, name: 'McpServer' } },
  precheck: [],
  execute: [
    {
      description: label,
      sql: `DELETE FROM "public"."McpServer" WHERE "source" = 'repo'`,
    },
  ],
  postcheck: [],
})
