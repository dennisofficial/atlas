import type pg from 'pg'
import { sharedPool } from '../client'
import { quoteIdent } from './lane'

const EMPTIED_SCHEMAS = ['public', 'v1_archive']

async function tableNames(client: pg.PoolClient): Promise<string[]> {
  const tables = await client.query<{ schemaname: string; tablename: string }>(
    'SELECT schemaname, tablename FROM pg_tables WHERE schemaname = ANY($1) ORDER BY schemaname, tablename',
    [EMPTIED_SCHEMAS],
  )
  return tables.rows.map((row) => `${quoteIdent(row.schemaname)}.${quoteIdent(row.tablename)}`)
}

async function tablesWithRows(params: {
  client: pg.PoolClient
  tables: string[]
}): Promise<string[]> {
  const { client, tables } = params
  const probes = tables.map((table, index) => `(SELECT ${index} AS index FROM ${table} LIMIT 1)`)
  const found = await client.query<{ index: number }>(probes.join(' UNION ALL '))
  return found.rows.flatMap((row) => tables[row.index] ?? [])
}

async function deleteRows(params: { client: pg.PoolClient; tables: string[] }): Promise<string[]> {
  const { client, tables } = params
  await client.query('BEGIN')
  await client.query(`LOCK TABLE ${tables.join(', ')} IN ACCESS EXCLUSIVE MODE`)
  const filled = await tablesWithRows({ client, tables })
  await client.query('SET LOCAL session_replication_role = replica')
  for (const table of filled) await client.query(`DELETE FROM ${table}`)
  await client.query('COMMIT')
  return filled
}

/**
 * Postgres TRUNCATE recreates the files of every table and index it names, which costs far more
 * than DELETE plus VACUUM on the few tables that hold rows. Both leave empty files behind. The
 * replica role skips foreign keys and row triggers, as TRUNCATE CASCADE does.
 */
export async function truncateAll(): Promise<void> {
  const client = await sharedPool().connect()
  try {
    const tables = await tableNames(client)
    const filled = tables.length > 0 ? await deleteRows({ client, tables }) : []
    if (filled.length > 0) await client.query(`VACUUM ${filled.join(', ')}`)
    client.release()
  } catch (error) {
    client.release(true)
    throw error
  }
}
