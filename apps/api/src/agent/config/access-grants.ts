import { createDb, createPool, type Db } from '@dltech/atlas-db'

import { accessRowsOf, accessStatementOf } from './access-statement'
import type { AccessSource } from './access-rows'
import { databaseUrlWithTls } from './database-url'
import type { AgentHostEnv } from './env'

const QUERY_TIMEOUT_MS = 10_000
const KEPT_CONNECTIONS = 1

export const accessSourceOf = (env: Pick<AgentHostEnv, 'databaseUrl'>): AccessSource => {
  let opened: Db | undefined
  const connection = (): Db => {
    if (opened !== undefined) return opened
    opened = createDb(
      createPool(databaseUrlWithTls(env.databaseUrl), {
        queryTimeoutMs: QUERY_TIMEOUT_MS,
        minIdle: KEPT_CONNECTIONS,
      }),
    )
    return opened
  }
  return {
    read: async (args) => {
      const db = connection()
      return accessRowsOf(
        await db.query(accessStatementOf({ db, userId: args.userId, projectId: args.projectId })),
      )
    },
  }
}
