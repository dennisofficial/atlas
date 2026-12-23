import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { Pool } from 'pg'

import { sqlEventStore, type SqlRunner, type SqlValue } from '../sql'
import { postgresEventStore } from '../postgres'
import { sqliteEventStore } from '../sqlite'
import { ESqlDialect, eventStoreSchema, headOf } from '..'
import { tablesOf } from '../sql-shape'

const suffix = (): string => crypto.randomUUID().replaceAll('-', '').slice(0, 8)

const ddlOf = (dialect: ESqlDialect, tablePrefix?: string): string[] => [
  ...eventStoreSchema(tablePrefix === undefined ? { dialect } : { dialect, tablePrefix }),
]

test('the exported DDL is idempotent where the dialect allows it', () => {
  const postgres = ddlOf(ESqlDialect.Postgres)
  expect(postgres).toHaveLength(6)
  expect(
    postgres.filter((statement) => statement.startsWith('CREATE TABLE IF NOT EXISTS')),
  ).toHaveLength(4)
  expect(
    postgres.filter((statement) => statement.startsWith('CREATE INDEX IF NOT EXISTS')),
  ).toHaveLength(2)
  expect(ddlOf(ESqlDialect.Sqlite)).toEqual(postgres)
  const mysql = ddlOf(ESqlDialect.Mysql)
  expect(mysql.filter((statement) => statement.startsWith('CREATE INDEX '))).toHaveLength(2)
  expect(mysql.some((statement) => statement.includes('CREATE INDEX IF NOT EXISTS'))).toBe(false)
})

test('the exported DDL names the tables of the prefix it is given', () => {
  const tables = tablesOf('own_')
  const statements = ddlOf(ESqlDialect.Postgres, 'own_')
  for (const name of Object.values(tables))
    expect(statements.some((statement) => statement.includes(` ${name} `))).toBe(true)
  expect(statements.join('\n')).not.toContain('atlas_sdk_stream_')
})

const sqlRunnerOf =
  (args: { db: Database; statements: string[] }): SqlRunner =>
  async (sql, params = []) => {
    args.statements.push(sql)
    if (/^\s*(select|with)\b/i.test(sql) || /returning\b/i.test(sql))
      return args.db.prepare(sql).all(...(params as SqlValue[])) as Readonly<
        Record<string, unknown>
      >[]
    args.db.prepare(sql).run(...(params as SqlValue[]))
    return []
  }

test('a SQL store with createTables: false issues no DDL and uses the migrated tables', async () => {
  const db = new Database(':memory:')
  for (const statement of ddlOf(ESqlDialect.Sqlite)) db.run(statement)
  const statements: string[] = []
  const store = sqlEventStore({
    query: sqlRunnerOf({ db, statements }),
    dialect: ESqlDialect.Sqlite,
    createTables: false,
  })
  await store.append({ streamId: 's', rows: [{ id: 'a', event: { type: 'user-said' } }] })
  expect((await store.read({ streamId: 's', after: 0 })).rows).toHaveLength(1)
  expect(statements.filter((statement) => /^\s*create\b/i.test(statement))).toEqual([])
})

test('a SQL store creates its tables unless it is told not to', async () => {
  const statements: string[] = []
  await headOf({
    store: sqlEventStore({
      query: sqlRunnerOf({ db: new Database(':memory:'), statements }),
      dialect: ESqlDialect.Sqlite,
    }),
    streamId: 's',
  })
  expect(statements.filter((statement) => /^\s*create\b/i.test(statement))).toHaveLength(6)
})

test('sqliteEventStore with createTables: false leaves the file alone', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'atlas-sdk-ddl-')), 'streams.sqlite')
  const created = sqliteEventStore(path)
  await created.append({ streamId: 's', rows: [{ id: 'a', event: { type: 'user-said' } }] })
  const migrated = sqliteEventStore({ path, createTables: false })
  expect(await headOf({ store: migrated, streamId: 's' })).toBe(1)
})

const databaseUrl = process.env.ATLAS_TEST_DATABASE_URL

const withRole = (url: string, role: string): string => {
  const parsed = new URL(url)
  parsed.username = role
  parsed.password = role
  return parsed.toString()
}

test.skipIf(databaseUrl === undefined || databaseUrl === '')(
  'a Postgres store reads tables a migration created without schema CREATE',
  async () => {
    const url = databaseUrl ?? ''
    const name = suffix()
    const tablePrefix = `sdk_ext_${name}_`
    const role = `sdk_app_${name}`
    const tables = tablesOf(tablePrefix)
    const owner = new Pool({ connectionString: url })
    let app: Pool | undefined
    try {
      await postgresEventStore({ db: owner, tablePrefix }).append({
        streamId: 's',
        rows: [{ id: 'a', event: { type: 'user-said' } }],
      })
      await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${role}'`)
      await owner.query(`GRANT USAGE ON SCHEMA public TO ${role}`)
      await owner.query(
        `GRANT SELECT, INSERT, UPDATE ON ${tables.row}, ${tables.snapshot}, ${tables.message}, ${tables.coverage} TO ${role}`,
      )
      app = new Pool({ connectionString: withRole(url, role) })
      const ownDdl = postgresEventStore({ db: app, tablePrefix })
      await expect(headOf({ store: ownDdl, streamId: 's' })).rejects.toThrow(
        /permission denied for schema public/,
      )
      const migrated = postgresEventStore({ db: app, tablePrefix, createTables: false })
      expect(await headOf({ store: migrated, streamId: 's' })).toBe(1)
      const read = await migrated.read({ streamId: 's', after: 0 })
      expect(read.rows.map((row) => row.event.type)).toEqual(['user-said'])
      expect(
        await migrated.append({ streamId: 's', rows: [{ id: 'b', event: { type: 'user-said' } }] }),
      ).toMatchObject({ stored: true, cursor: 2 })
    } finally {
      await app?.end()
      await owner.query(`DROP OWNED BY ${role}`)
      await owner.query(`DROP ROLE IF EXISTS ${role}`)
      await owner.query(
        `DROP TABLE IF EXISTS ${tables.row}, ${tables.snapshot}, ${tables.message}, ${tables.coverage}`,
      )
      await owner.end()
    }
  },
)
