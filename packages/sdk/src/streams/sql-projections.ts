import type {
  StoreCoverage,
  StoreLatestSnapshotQuery,
  StoreMessageAtQuery,
  StoreMessageEntry,
  StoreMessageQuery,
  StoreSnapshot,
  StoreSnapshotQuery,
} from './port'
import {
  messageOf,
  number,
  snapshotOf,
  type SqlRunner,
  type SqlShape,
  type SqlTables,
  type SqlValue,
} from './sql-shape'

type ProjectionDeps = { query: SqlRunner; shape: SqlShape; tables: SqlTables }

/** Rows per statement: D1 binds at most 100 parameters, and a snapshot takes seven. */
const ROWS_PER_INSERT = 14

const chunksOf = <T>(items: readonly T[]): T[][] => {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += ROWS_PER_INSERT)
    chunks.push(items.slice(index, index + ROWS_PER_INSERT))
  return chunks
}

const snapshotValues = (snapshot: StoreSnapshot): SqlValue[] => [
  snapshot.streamId,
  snapshot.fingerprint,
  snapshot.kind ?? 'start',
  snapshot.rowCursor,
  snapshot.position,
  snapshot.chunkCount,
  JSON.stringify(snapshot.state),
]

const messageValues = (entry: StoreMessageEntry): SqlValue[] => [
  entry.streamId,
  entry.fingerprint,
  entry.messageId,
  entry.rowCursor,
  entry.position,
  entry.chunkCount,
]

/** Writes asked for in one tick leave in one statement, so an append pays one round trip for them. */
const together = <T>(write: (items: readonly T[]) => Promise<void>) => {
  let waiting: T[] = []
  let flush: Promise<void> | undefined
  return (item: T): Promise<void> => {
    waiting.push(item)
    flush ??= Promise.resolve().then(() => {
      const items = waiting
      waiting = []
      flush = undefined
      return write(items)
    })
    return flush
  }
}

export const projectionsOf = (deps: ProjectionDeps) => {
  const { query, shape, tables } = deps
  const p = shape.param

  const insert = async (args: {
    table: 'snapshot' | 'message'
    columns: string
    rows: readonly SqlValue[][]
  }): Promise<void> => {
    for (const chunk of chunksOf(args.rows)) {
      let index = 0
      const values = chunk.map((row) => `(${row.map(() => p((index += 1))).join(', ')})`)
      await query(
        `INSERT INTO ${tables[args.table]} (${args.columns})
         VALUES ${values.join(', ')} ${shape.duplicate(args.table)}`,
        chunk.flat(),
      )
    }
  }

  const putSnapshots = (snapshots: readonly StoreSnapshot[]): Promise<void> =>
    insert({
      table: 'snapshot',
      columns: 'stream_id, fingerprint, kind, row_cursor, position, chunk_count, state',
      rows: snapshots.map(snapshotValues),
    })

  const putMessages = (entries: readonly StoreMessageEntry[]): Promise<void> =>
    insert({
      table: 'message',
      columns: 'stream_id, fingerprint, message_id, row_cursor, position, chunk_count',
      rows: entries.map(messageValues),
    })

  return {
    putSnapshot: together(putSnapshots),
    putMessage: together(putMessages),
    snapshotAt: async (queryArgs: StoreSnapshotQuery) => {
      const rows = await query(
        `SELECT * FROM ${tables.snapshot}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)}
           AND kind = ${p(3)} AND row_cursor = ${p(4)} AND position = ${p(5)} LIMIT 1`,
        [
          queryArgs.streamId,
          queryArgs.fingerprint,
          'start',
          queryArgs.rowCursor,
          queryArgs.position,
        ],
      )
      const record = rows[0]
      return record === undefined ? undefined : snapshotOf(record)
    },
    latestSnapshot: async (queryArgs: StoreLatestSnapshotQuery) => {
      const rows = await query(
        `SELECT * FROM ${tables.snapshot}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)} AND row_cursor <= ${p(3)}
         ORDER BY row_cursor DESC, position DESC LIMIT 1`,
        [queryArgs.streamId, queryArgs.fingerprint, queryArgs.atOrBeforeRow],
      )
      const record = rows[0]
      return record === undefined ? undefined : snapshotOf(record)
    },
    messageAt: async (queryArgs: StoreMessageAtQuery) => {
      const rows = await query(
        `SELECT * FROM ${tables.message}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)} AND message_id = ${p(3)} LIMIT 1`,
        [queryArgs.streamId, queryArgs.fingerprint, queryArgs.messageId],
      )
      const record = rows[0]
      return record === undefined ? undefined : messageOf(record)
    },
    messages: async (queryArgs: StoreMessageQuery) => {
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
      if (queryArgs.before !== undefined && before === undefined) return []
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
    putCoverage: async (coverage: StoreCoverage) => {
      await query(
        `INSERT INTO ${tables.coverage} (stream_id, fingerprint, row_cursor)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}) ${shape.raiseCoverage(tables.coverage)}`,
        [coverage.streamId, coverage.fingerprint, coverage.rowCursor],
      )
    },
    coverage: async (args: { streamId: string; fingerprint: string }) => {
      const rows = await query(
        `SELECT row_cursor FROM ${tables.coverage}
         WHERE stream_id = ${p(1)} AND fingerprint = ${p(2)} LIMIT 1`,
        [args.streamId, args.fingerprint],
      )
      const record = rows[0]
      return record === undefined ? undefined : number(record.row_cursor)
    },
  }
}
