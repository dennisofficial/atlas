import type { StoreMessageEntry, StoreSnapshot } from './port'

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite'

export type SqlValue = string | number | null

/** One query function, as Prisma `$queryRawUnsafe`, Drizzle, Neon or D1 gives you. */
export type SqlRunner = (
  sql: string,
  params?: readonly SqlValue[],
) => Promise<Readonly<Record<string, unknown>>[]>

export type SqlEventStoreOptions = {
  query: SqlRunner
  dialect: SqlDialect
  /** A prefix for the four tables. Defaults to `atlas_sdk_stream_`. */
  tablePrefix?: string | undefined
}

export type SqlTables = { head: string; row: string; snapshot: string; message: string }

export const DEFAULT_PREFIX = 'atlas_sdk_stream_'

export const tablesOf = (prefix: string): SqlTables => ({
  head: `${prefix}head`,
  row: `${prefix}row`,
  snapshot: `${prefix}snapshot`,
  message: `${prefix}message`,
})

export const schemaOf = (tables: SqlTables): readonly string[] => [
  `CREATE TABLE IF NOT EXISTS ${tables.head} (
    stream_id VARCHAR(255) PRIMARY KEY,
    cursor BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ${tables.row} (
    stream_id VARCHAR(255) NOT NULL,
    cursor BIGINT NOT NULL,
    id VARCHAR(255) NOT NULL,
    event TEXT NOT NULL,
    PRIMARY KEY (stream_id, cursor),
    UNIQUE (stream_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS ${tables.snapshot} (
    stream_id VARCHAR(255) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    row_cursor BIGINT NOT NULL,
    position BIGINT NOT NULL,
    chunk_count BIGINT NOT NULL,
    state TEXT NOT NULL,
    PRIMARY KEY (stream_id, fingerprint, row_cursor, position)
  )`,
  `CREATE TABLE IF NOT EXISTS ${tables.message} (
    stream_id VARCHAR(255) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    message_id VARCHAR(255) NOT NULL,
    row_cursor BIGINT NOT NULL,
    position BIGINT NOT NULL,
    chunk_count BIGINT NOT NULL,
    PRIMARY KEY (stream_id, fingerprint, message_id)
  )`,
]

export const isSchemaConflict = (error: unknown): boolean =>
  error instanceof Error && /already exists|duplicate/i.test(error.message)

export type SqlShape = {
  param: (index: number) => string
  ignoreConflict: string
  upsertHead: (head: string) => string
}

export const shapeOf = (dialect: SqlDialect): SqlShape => {
  if (dialect === 'postgres')
    return {
      param: (index) => `$${String(index)}`,
      ignoreConflict: 'ON CONFLICT DO NOTHING',
      upsertHead: (head) =>
        `INSERT INTO ${head} (stream_id, cursor) VALUES ($1, $2)
         ON CONFLICT (stream_id) DO UPDATE SET cursor = ${head}.cursor + $2 RETURNING cursor`,
    }
  if (dialect === 'mysql')
    return {
      param: () => '?',
      ignoreConflict: 'ON DUPLICATE KEY UPDATE id = id',
      upsertHead: () => '',
    }
  return {
    param: () => '?',
    ignoreConflict: 'ON CONFLICT DO NOTHING',
    upsertHead: (head) =>
      `INSERT INTO ${head} (stream_id, cursor) VALUES ($1, $2)
       ON CONFLICT (stream_id) DO UPDATE SET cursor = ${head}.cursor + $2 RETURNING cursor`,
  }
}

export const number = (value: unknown): number => Number(value ?? 0)

export const rowOf = (record: Record<string, unknown>): { cursor: number; event: unknown } => ({
  cursor: number(record.cursor),
  event: JSON.parse(String(record.event)),
})

export const snapshotOf = (record: Record<string, unknown>): StoreSnapshot => ({
  streamId: String(record.stream_id),
  fingerprint: String(record.fingerprint),
  rowCursor: number(record.row_cursor),
  position: number(record.position),
  chunkCount: number(record.chunk_count),
  state: JSON.parse(String(record.state)),
})

export const messageOf = (record: Record<string, unknown>): StoreMessageEntry => ({
  streamId: String(record.stream_id),
  fingerprint: String(record.fingerprint),
  messageId: String(record.message_id),
  rowCursor: number(record.row_cursor),
  position: number(record.position),
  chunkCount: number(record.chunk_count),
})
