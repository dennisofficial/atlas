import type { RemoteStoredEvent } from '../remote/types'
import type { StoreAppendArgs, StoreAppendResult, StoreRow } from './port'
import { uniqueRowsOf } from './port'
import { insertPostgresRows } from './sql-append-postgres'
import {
  ESqlDialect,
  number,
  seqOf,
  type SqlRunner,
  type SqlShape,
  type SqlTables,
} from './sql-shape'

const ALLOCATE_ATTEMPTS = 32

type AppendDeps = {
  query: SqlRunner
  shape: SqlShape
  tables: SqlTables
  dialect: ESqlDialect
}

const cursorsOf = async (args: {
  deps: AppendDeps
  streamId: string
  ids: readonly string[]
}): Promise<Map<string, number>> => {
  const { query, shape, tables } = args.deps
  const found = new Map<string, number>()
  if (args.ids.length === 0) return found
  const marks = args.ids.map((_, index) => shape.param(index + 2)).join(', ')
  const rows = await query(
    `SELECT id, cursor FROM ${tables.row} WHERE stream_id = ${shape.param(1)} AND id IN (${marks})`,
    [args.streamId, ...args.ids],
  )
  for (const record of rows) found.set(String(record.id), number(record.cursor))
  return found
}

const insertAtNextCursor = async (args: {
  deps: AppendDeps
  streamId: string
  row: StoreRow
}): Promise<void> => {
  const { query, shape, tables } = args.deps
  const insert = `INSERT INTO ${tables.row} (stream_id, cursor, id, event, seq)
    SELECT ${shape.param(1)}, COALESCE(MAX(cursor), 0) + 1, ${shape.param(2)}, ${shape.param(3)}, ${shape.param(4)}
    FROM ${tables.row} WHERE stream_id = ${shape.param(5)}`
  const params = [
    args.streamId,
    args.row.id,
    JSON.stringify(args.row.event),
    seqOf(args.row.event),
    args.streamId,
  ]
  const clause = shape.duplicate('row')
  await query(shape.raisesOnDuplicate ? insert : `${insert} ${clause}`, params)
}

const storeRow = async (args: {
  deps: AppendDeps
  streamId: string
  row: StoreRow
  stored: Map<string, number>
}): Promise<void> => {
  let lastError: unknown
  for (let attempt = 0; attempt < ALLOCATE_ATTEMPTS; attempt += 1) {
    try {
      await insertAtNextCursor(args)
    } catch (error) {
      if (!args.deps.shape.raisesOnDuplicate) throw error
      lastError = error
    }
    const found = await cursorsOf({
      deps: args.deps,
      streamId: args.streamId,
      ids: [args.row.id],
    })
    const cursor = found.get(args.row.id)
    if (cursor !== undefined) {
      args.stored.set(args.row.id, cursor)
      return
    }
  }
  if (lastError !== undefined) throw lastError
  throw new Error(`could not allocate a cursor for row ${args.row.id}`)
}

const storeRowsAtOnce = async (args: {
  deps: AppendDeps
  streamId: string
  rows: readonly StoreRow[]
  stored: Map<string, number>
}): Promise<void> => {
  const { deps, streamId, stored } = args
  let missing = args.rows.filter((row) => !stored.has(row.id))
  for (let attempt = 0; missing.length > 0; attempt += 1) {
    if (attempt === ALLOCATE_ATTEMPTS)
      throw new Error(`could not allocate a cursor for row ${missing[0]?.id ?? ''}`)
    if (attempt > 0)
      for (const [id, cursor] of await cursorsOf({
        deps,
        streamId,
        ids: missing.map((row) => row.id),
      }))
        stored.set(id, cursor)
    missing = missing.filter((row) => !stored.has(row.id))
    if (missing.length === 0) return
    const inserted = await insertPostgresRows({ ...deps, streamId, rows: missing })
    for (const [id, cursor] of inserted) stored.set(id, cursor)
    missing = missing.filter((row) => !stored.has(row.id))
  }
}

export const appendOf =
  (deps: AppendDeps) =>
  async (args: StoreAppendArgs): Promise<StoreAppendResult> => {
    const rows = uniqueRowsOf(args.rows)
    const existing = await cursorsOf({
      deps,
      streamId: args.streamId,
      ids: rows.map((row) => row.id),
    })
    const stored = new Map(existing)
    if (deps.dialect === ESqlDialect.Postgres)
      await storeRowsAtOnce({ deps, streamId: args.streamId, rows, stored })
    for (const row of rows) {
      if (stored.has(row.id)) continue
      await storeRow({ deps, streamId: args.streamId, row, stored })
    }
    const head = await headOf(deps, args.streamId)
    const result: RemoteStoredEvent[] = args.rows.map((row) => ({
      cursor: stored.get(row.id) ?? head,
      event: row.event,
    }))
    return {
      stored: rows.length > existing.size,
      duplicate: rows.length > 0 && rows.length === existing.size,
      cursor: head,
      rows: result,
    }
  }

export const headOf = async (
  deps: Pick<AppendDeps, 'query' | 'shape' | 'tables'>,
  streamId: string,
): Promise<number> => {
  const rows = await deps.query(
    `SELECT COALESCE(MAX(cursor), 0) AS head FROM ${deps.tables.row} WHERE stream_id = ${deps.shape.param(1)}`,
    [streamId],
  )
  return number(rows[0]?.head)
}
