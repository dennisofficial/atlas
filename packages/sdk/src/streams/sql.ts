import type { RemoteEventStore, StoreReadArgs, StoreReadResult } from './port'
import { appendOf, headOf, lastSeqOf } from './sql-append'
import { projectionsOf } from './sql-projections'
import {
  DEFAULT_PREFIX,
  isSchemaConflict,
  rowOf,
  schemaOf,
  shapeOf,
  tablesOf,
  type SqlEventStoreOptions,
} from './sql-shape'

export { ESqlDialect, type SqlEventStoreOptions, type SqlRunner, type SqlValue } from './sql-shape'

/**
 * A SQL event store over one `query(sql, params)` function, covering Postgres, MySQL and SQLite.
 * Prisma `$queryRawUnsafe`, Drizzle, Neon, PlanetScale, Turso and D1 plug in without a new adapter.
 */
export const sqlEventStore = (options: SqlEventStoreOptions): RemoteEventStore => {
  const shape = shapeOf(options.dialect)
  const tables = tablesOf(options.tablePrefix ?? DEFAULT_PREFIX)
  const query = options.query
  const deps = { query, shape, tables, dialect: options.dialect }
  const projections = projectionsOf({ query, shape, tables })
  let booted: Promise<void> | undefined

  const boot = (): Promise<void> => {
    booted ??= (async () => {
      for (const statement of schemaOf(tables)) {
        try {
          await query(statement)
        } catch (error) {
          if (!isSchemaConflict(error)) throw error
        }
      }
    })()
    return booted
  }

  const append = appendOf(deps)

  const read = async (args: StoreReadArgs): Promise<StoreReadResult> => {
    await boot()
    const rows = await query(
      `SELECT cursor, event FROM ${tables.row}
       WHERE stream_id = ${shape.param(1)} AND cursor > ${shape.param(2)}
       ORDER BY cursor ASC LIMIT ${shape.param(3)}`,
      [args.streamId, args.after, args.limit ?? 1000],
    )
    return {
      rows: rows.map((record) => {
        const row = rowOf(record)
        return { cursor: row.cursor, event: row.event as StoreReadResult['rows'][number]['event'] }
      }),
      head: await headOf(deps, args.streamId),
    }
  }

  return {
    append: async (args) => {
      await boot()
      return append(args)
    },
    read,
    head: async ({ streamId }) => {
      await boot()
      return headOf(deps, streamId)
    },
    lastSeq: async ({ streamId }) => {
      await boot()
      return lastSeqOf(deps, streamId)
    },
    putSnapshot: async (snapshot) => {
      await boot()
      await projections.putSnapshot(snapshot)
    },
    snapshotAt: async (queryArgs) => {
      await boot()
      return projections.snapshotAt(queryArgs)
    },
    latestSnapshot: async (queryArgs) => {
      await boot()
      return projections.latestSnapshot(queryArgs)
    },
    putMessage: async (entry) => {
      await boot()
      await projections.putMessage(entry)
    },
    messages: async (queryArgs) => {
      await boot()
      return projections.messages(queryArgs)
    },
  }
}
