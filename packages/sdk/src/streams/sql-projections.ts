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

export const projectionsOf = (deps: ProjectionDeps) => {
  const { query, shape, tables } = deps
  const p = shape.param

  return {
    putSnapshot: async (snapshot: StoreSnapshot) => {
      await query(
        `INSERT INTO ${tables.snapshot} (stream_id, fingerprint, kind, row_cursor, position, chunk_count, state)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, ${p(6)}, ${p(7)}) ${shape.duplicate('snapshot')}`,
        [
          snapshot.streamId,
          snapshot.fingerprint,
          snapshot.kind ?? 'start',
          snapshot.rowCursor,
          snapshot.position,
          snapshot.chunkCount,
          JSON.stringify(snapshot.state),
        ],
      )
    },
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
    putMessage: async (entry: StoreMessageEntry) => {
      await query(
        `INSERT INTO ${tables.message} (stream_id, fingerprint, message_id, row_cursor, position, chunk_count)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)}, ${p(6)}) ${shape.duplicate('message')}`,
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
