import type {
  RemoteEventStore,
  StoreAppendArgs,
  StoreAppendResult,
  StoreMessageQuery,
  StoreReadArgs,
  StoreReadResult,
  StoreRow,
  StoreSnapshotQuery,
} from './port'
import {
  DEFAULT_PREFIX,
  isSchemaConflict,
  messageOf,
  number,
  rowOf,
  schemaOf,
  shapeOf,
  snapshotOf,
  tablesOf,
  type SqlEventStoreOptions,
  type SqlValue,
} from './sql-shape'

export type { SqlDialect, SqlEventStoreOptions, SqlRunner, SqlValue } from './sql-shape'

/**
 * A SQL event store over one `query(sql, params)` function, covering Postgres, MySQL and SQLite.
 * Prisma `$queryRawUnsafe`, Drizzle, Neon, PlanetScale, Turso and D1 plug in without a new adapter.
 */
export const sqlEventStore = (options: SqlEventStoreOptions): RemoteEventStore => {
  const dialect = options.dialect
  const shape = shapeOf(dialect)
  const tables = tablesOf(options.tablePrefix ?? DEFAULT_PREFIX)
  const query = options.query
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

  const p = (index: number): string => shape.param(index)

  const headOf = async (streamId: string): Promise<number> => {
    const rows = await query(`SELECT cursor FROM ${tables.head} WHERE stream_id = ${p(1)}`, [
      streamId,
    ])
    const record = rows[0]
    return record === undefined ? 0 : number(record.cursor)
  }

  const allocate = async (streamId: string, count: number): Promise<number> => {
    if (count === 0) return headOf(streamId)
    if (dialect === 'mysql') {
      await query(
        `INSERT INTO ${tables.head} (stream_id, cursor) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE cursor = cursor + ?`,
        [streamId, count, count],
      )
      return headOf(streamId)
    }
    const sql = shape.upsertHead(tables.head).replaceAll('$1', p(1)).replaceAll('$2', p(2))
    const rows = await query(
      sql,
      dialect === 'postgres' ? [streamId, count] : [streamId, count, count],
    )
    const record = rows[0]
    return record === undefined ? headOf(streamId) : number(record.cursor)
  }

  const existingOf = async (
    streamId: string,
    ids: readonly string[],
  ): Promise<Map<string, number>> => {
    const found = new Map<string, number>()
    if (ids.length === 0) return found
    const marks = ids.map((_, index) => p(index + 2)).join(', ')
    const rows = await query(
      `SELECT id, cursor FROM ${tables.row} WHERE stream_id = ${p(1)} AND id IN (${marks})`,
      [streamId, ...ids],
    )
    for (const record of rows) found.set(String(record.id), number(record.cursor))
    return found
  }

  const append = async (args: StoreAppendArgs): Promise<StoreAppendResult> => {
    await boot()
    const existing = await existingOf(
      args.streamId,
      args.rows.map((row) => row.id),
    )
    const fresh = args.rows.filter((row) => !existing.has(row.id))
    const cursor = await allocate(args.streamId, fresh.length)
    const base = cursor - fresh.length + 1
    const stored = new Map(existing)
    for (const [index, row] of fresh.entries()) {
      const at = base + index
      try {
        await query(
          `INSERT INTO ${tables.row} (stream_id, cursor, id, event)
           VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}) ${shape.ignoreConflict}`,
          [args.streamId, at, row.id, JSON.stringify(row.event)],
        )
        stored.set(row.id, at)
      } catch (error) {
        const found = (await existingOf(args.streamId, [row.id])).get(row.id)
        if (found === undefined) throw error
        stored.set(row.id, found)
      }
    }
    const head = await headOf(args.streamId)
    return {
      stored: fresh.length > 0,
      duplicate: fresh.length === 0,
      cursor: head,
      rows: args.rows.map((row) => ({
        cursor: stored.get(row.id) ?? head,
        event: row.event,
      })),
    }
  }

  const read = async (args: StoreReadArgs): Promise<StoreReadResult> => {
    await boot()
    const rows = await query(
      `SELECT cursor, event FROM ${tables.row}
       WHERE stream_id = ${p(1)} AND cursor > ${p(2)} ORDER BY cursor ASC LIMIT ${p(3)}`,
      [args.streamId, args.after, args.limit ?? 1000],
    )
    return {
      rows: rows.map((record) => {
        const row = rowOf(record)
        return { cursor: row.cursor, event: row.event as StoreRow['event'] }
      }),
      head: await headOf(args.streamId),
    }
  }

  return {
    append,
    read,
    head: async ({ streamId }) => {
      await boot()
      return headOf(streamId)
    },
    putSnapshot: async (snapshot) => {
      await boot()
      await query(
        `INSERT INTO ${tables.snapshot} (stream_id, fingerprint, row_cursor, position, chunk_count, state)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, ${p(6)}) ${shape.ignoreConflict}`,
        [
          snapshot.streamId,
          snapshot.fingerprint,
          snapshot.rowCursor,
          snapshot.position,
          snapshot.chunkCount,
          JSON.stringify(snapshot.state),
        ],
      )
    },
    snapshotAt: async (queryArgs: StoreSnapshotQuery) => {
      await boot()
      const rows = await query(
        `SELECT * FROM ${tables.snapshot}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)}
           AND row_cursor = ${p(3)} AND position = ${p(4)} LIMIT 1`,
        [queryArgs.streamId, queryArgs.fingerprint, queryArgs.rowCursor, queryArgs.position],
      )
      const record = rows[0]
      return record === undefined ? undefined : snapshotOf(record)
    },
    latestSnapshot: async (queryArgs) => {
      await boot()
      const rows = await query(
        `SELECT * FROM ${tables.snapshot}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)} AND row_cursor <= ${p(3)}
         ORDER BY row_cursor DESC, position DESC LIMIT 1`,
        [queryArgs.streamId, queryArgs.fingerprint, queryArgs.atOrBeforeRow],
      )
      const record = rows[0]
      return record === undefined ? undefined : snapshotOf(record)
    },
    putMessage: async (entry) => {
      await boot()
      await query(
        `INSERT INTO ${tables.message} (stream_id, fingerprint, message_id, row_cursor, position, chunk_count)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, ${p(6)}) ${shape.ignoreConflict}`,
        [
          entry.streamId,
          entry.fingerprint,
          entry.messageId,
          entry.rowCursor,
          entry.position,
          entry.chunkCount,
        ],
      )
    },
    messages: async (queryArgs: StoreMessageQuery) => {
      await boot()
      const before =
        queryArgs.before === undefined
          ? undefined
          : (
              await query(
                `SELECT position FROM ${tables.message}
                 WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)}
                   AND message_id = ${p(3)} LIMIT 1`,
                [queryArgs.streamId, queryArgs.fingerprint, queryArgs.before],
              )
            )[0]
      const boundary = before === undefined ? '' : `AND position < ${p(3)}`
      const params: SqlValue[] = [
        queryArgs.streamId,
        queryArgs.fingerprint,
        ...(before === undefined ? [] : [number(before.position)]),
      ]
      params.push(queryArgs.limit)
      const rows = await query(
        `SELECT * FROM ${tables.message}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)} ${boundary}
         ORDER BY position DESC LIMIT ${p(params.length)}`,
        params,
      )
      return rows.map(messageOf).reverse()
    },
  }
}
