import type { StoreMessageEntry, StoreSnapshot } from './port'

export enum ESqlDialect {
  Postgres = 'postgres',
  Mysql = 'mysql',
  Sqlite = 'sqlite',
}

export type SqlValue = string | number | null

/** One query function, as Prisma `$queryRawUnsafe`, Drizzle, Neon or D1 gives you. */
export type SqlRunner = (
  sql: string,
  params?: readonly SqlValue[],
) => Promise<Readonly<Record<string, unknown>>[]>

export type SqlEventStoreOptions = {
  query: SqlRunner
  dialect: ESqlDialect
  /** A prefix for the three tables. Defaults to `atlas_sdk_stream_`. */
  tablePrefix?: string | undefined
  /** Create the tables on first use. Set `false` when a migration owns them. Defaults to `true`. */
  createTables?: boolean | undefined
}

export type EventStoreSchemaOptions = {
  dialect: ESqlDialect
  tablePrefix?: string | undefined
}

export type SqlTables = { row: string; snapshot: string; message: string; coverage: string }

export const DEFAULT_PREFIX = 'atlas_sdk_stream_'

export const tablesOf = (prefix: string): SqlTables => ({
  row: `${prefix}row`,
  snapshot: `${prefix}snapshot`,
  message: `${prefix}message`,
  coverage: `${prefix}coverage`,
})

const ddlOf = (tables: SqlTables, index: string): readonly string[] => [
  `CREATE TABLE IF NOT EXISTS ${tables.row} (
    stream_id VARCHAR(255) NOT NULL,
    cursor BIGINT NOT NULL,
    id VARCHAR(255) NOT NULL,
    seq BIGINT NULL,
    event TEXT NOT NULL,
    PRIMARY KEY (stream_id, cursor),
    UNIQUE (stream_id, id)
  )`,
  `${index} ${tables.row}_seq ON ${tables.row} (stream_id, seq)`,
  `CREATE TABLE IF NOT EXISTS ${tables.snapshot} (
    stream_id VARCHAR(255) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    kind VARCHAR(16) NOT NULL DEFAULT 'start',
    row_cursor BIGINT NOT NULL,
    position BIGINT NOT NULL,
    chunk_count BIGINT NOT NULL,
    state TEXT NOT NULL,
    PRIMARY KEY (stream_id, fingerprint, row_cursor, position, kind)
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
  `${index} ${tables.message}_position ON ${tables.message} (stream_id, fingerprint, position)`,
  `CREATE TABLE IF NOT EXISTS ${tables.coverage} (
    stream_id VARCHAR(255) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    row_cursor BIGINT NOT NULL,
    PRIMARY KEY (stream_id, fingerprint)
  )`,
]

export const schemaOf = (tables: SqlTables): readonly string[] => ddlOf(tables, 'CREATE INDEX')

/**
 * The DDL the SQL stores create, for a migration that owns the tables. MySQL has no
 * `CREATE INDEX IF NOT EXISTS`, so only Postgres and SQLite get the idempotent form.
 */
export const eventStoreSchema = (options: EventStoreSchemaOptions): readonly string[] =>
  ddlOf(
    tablesOf(options.tablePrefix ?? DEFAULT_PREFIX),
    options.dialect === ESqlDialect.Mysql ? 'CREATE INDEX' : 'CREATE INDEX IF NOT EXISTS',
  )

export const isSchemaConflict = (error: unknown): boolean =>
  error instanceof Error && /already exists|duplicate/i.test(error.message)

export type SqlShape = {
  param: (index: number) => string
  /** A no-op that names a column the target table has, so a duplicate write stores nothing. */
  duplicate: (table: keyof SqlTables) => string
  /** Raise the stored row cursor to the larger of the stored and offered values. */
  raiseCoverage: (table: string) => string
  /** Whether a duplicate cursor raises instead of being skipped, so the append retries. */
  raisesOnDuplicate: boolean
}

const NOOP_COLUMN: Record<keyof SqlTables, string> = {
  row: 'id',
  snapshot: 'stream_id',
  message: 'stream_id',
  coverage: 'stream_id',
}

const noopOf = (dialect: ESqlDialect): ((table: keyof SqlTables) => string) =>
  dialect === ESqlDialect.Mysql
    ? (table) => `ON DUPLICATE KEY UPDATE ${NOOP_COLUMN[table]} = ${NOOP_COLUMN[table]}`
    : () => 'ON CONFLICT DO NOTHING'

const raiseOf =
  (dialect: ESqlDialect) =>
  (table: string): string =>
    dialect === ESqlDialect.Mysql
      ? `ON DUPLICATE KEY UPDATE row_cursor = IF(VALUES(row_cursor) > row_cursor, VALUES(row_cursor), row_cursor)`
      : `ON CONFLICT (stream_id, fingerprint) DO UPDATE SET row_cursor = CASE WHEN ${table}.row_cursor < excluded.row_cursor THEN excluded.row_cursor ELSE ${table}.row_cursor END`

export const shapeOf = (dialect: ESqlDialect): SqlShape => ({
  param: (index) => (dialect === ESqlDialect.Postgres ? `$${String(index)}` : '?'),
  duplicate: noopOf(dialect),
  raiseCoverage: raiseOf(dialect),
  raisesOnDuplicate: dialect === ESqlDialect.Mysql,
})

export const number = (value: unknown): number => Number(value ?? 0)

export const rowOf = (record: Record<string, unknown>): { cursor: number; event: unknown } => ({
  cursor: number(record.cursor),
  event: JSON.parse(String(record.event)),
})

export const snapshotOf = (record: Record<string, unknown>): StoreSnapshot => ({
  streamId: String(record.stream_id),
  fingerprint: String(record.fingerprint),
  kind: record.kind === 'head' ? 'head' : 'start',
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

export const seqOf = (event: { seq?: unknown }): number | null =>
  typeof event.seq === 'number' && Number.isSafeInteger(event.seq) ? event.seq : null
