import { number, seqOf, type SqlRunner, type SqlTables } from './sql-shape'
import type { StoreRow } from './port'

/**
 * Store many rows in one Postgres statement and answer the cursors it assigned. The first row claims
 * the next cursor and the rest follow only when it won, so a concurrent writer never splits a batch:
 * the loser stores nothing and offers its rows again.
 */
export const insertPostgresRows = async (args: {
  query: SqlRunner
  tables: SqlTables
  streamId: string
  rows: readonly StoreRow[]
}): Promise<Map<string, number>> => {
  const table = args.tables.row
  const stream = 'CAST($1 AS VARCHAR)'
  const offered = args.rows.map((row) => ({
    id: row.id,
    event: JSON.stringify(row.event),
    seq: seqOf(row.event),
  }))
  const records = await args.query(
    `WITH offered AS (
       SELECT n, value->>'id' AS id, value->>'event' AS event, CAST(value->>'seq' AS BIGINT) AS seq
       FROM json_array_elements(CAST($2 AS JSON)) WITH ORDINALITY AS item(value, n)
     ), base AS (
       SELECT COALESCE(MAX(cursor), 0) AS head FROM ${table} WHERE stream_id = ${stream}
     ), claim AS (
       INSERT INTO ${table} (stream_id, cursor, id, event, seq)
       SELECT ${stream}, base.head + 1, id, event, seq FROM offered, base WHERE n = 1
       ON CONFLICT DO NOTHING RETURNING id, cursor
     ), rest AS (
       INSERT INTO ${table} (stream_id, cursor, id, event, seq)
       SELECT ${stream}, claim.cursor + n - 1, offered.id, offered.event, offered.seq
       FROM offered, claim WHERE n > 1 ORDER BY n
       ON CONFLICT DO NOTHING RETURNING id, cursor
     )
     SELECT id, cursor FROM claim UNION ALL SELECT id, cursor FROM rest`,
    [args.streamId, JSON.stringify(offered)],
  )
  return new Map(records.map((record) => [String(record.id), number(record.cursor)]))
}
