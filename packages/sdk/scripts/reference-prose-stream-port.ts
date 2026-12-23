import type { ReferenceGroupProse } from './reference-prose-types'

const storeMembers = {
  append: 'Append rows with a monotonic cursor. Dedup on `(streamId, row id)`.',
  read: 'Read rows after a cursor, oldest first, with a limit.',
  head: 'The highest cursor the store holds for a stream, or `0`.',
  putSnapshot:
    'Store a projector snapshot, either at a message start or at the head an append reached.',
  snapshotAt: 'Read the snapshot for one row cursor and chunk position.',
  latestSnapshot: 'Read the newest snapshot at or before a row cursor.',
  putMessage: 'Store one message entry in projection order.',
  messages: 'Read message entries, newest last, optionally before a message id.',
  messageAt: 'Read one message entry by id, or `undefined` when it is not indexed.',
  putCoverage: 'Record the highest row whose message entries are complete.',
  coverage: 'The highest row whose message entries are complete, or `undefined`.',
}

export const streamStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Stream stores',
    intro:
      'A stream store keeps a finished UI stream so a page can resume it after a reload or a dropped connection. The port is small enough for any database, KV or object store: append rows with a cursor, read after a cursor, and optionally keep snapshots, message entries and their coverage cursor. Every fast path above it lives in the SDK, so every adapter behaves the same. A store without the optional methods still works and reads the whole log, which is the behaviour before snapshots.',
    entries: [
      {
        name: 'RemoteEventStore',
        summary:
          'The store port: `append`, `read`, and optional `head`, `putSnapshot`, `snapshotAt`, `latestSnapshot`, `putMessage`, `messages`, `putCoverage` and `coverage`. Implement it to keep a stream anywhere.',
        members: storeMembers,
      },
      {
        name: 'StoreRow',
        summary: 'One row to append: the event and the id the store dedups on.',
        members: {
          id: 'A stable row id. A resend with the same id stores nothing.',
          event: 'The event.',
        },
      },
      {
        name: 'StoreAppendArgs',
        summary: 'The stream and the rows to append.',
        members: { streamId: 'The stream the rows belong to.', rows: 'The rows, in order.' },
      },
      {
        name: 'StoreAppendResult',
        summary:
          'What an append stored: `stored` when at least one row was new, `duplicate` when every row was already there, the stream cursor after the append, and the stored events with their cursors.',
        members: {
          stored: 'At least one row was new.',
          duplicate: 'Every row was already stored.',
          cursor: 'The highest cursor the store holds for the stream after the append.',
          rows: 'The appended events with their cursors, in the order they were given.',
        },
      },
      {
        name: 'StoreReadArgs',
        summary: 'A stream, a cursor and an optional page size.',
        members: {
          streamId: 'The stream.',
          after: 'Return rows with a cursor greater than this.',
          limit: 'Rows per read. Defaults to 1000.',
        },
      },
      {
        name: 'StoreReadResult',
        summary: 'One page of rows and the stream head.',
        members: {
          rows: 'The rows after the cursor, oldest first.',
          head: 'The highest cursor the store holds, even past the page.',
        },
      },
      {
        name: 'StoreSnapshot',
        summary:
          'A projector snapshot with the row cursor and chunk position it belongs to. A `start` snapshot is a message anchor a token may name; a `head` snapshot only seeds the next derivation. Treat `state` as opaque.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash the snapshot was taken for.',
          kind: '`start` for a message anchor, `head` for the end of an append.',
          rowCursor: 'The last row the snapshot covers. A resume reads rows after it.',
          position: 'The chunk position of the message that begins here.',
          chunkCount: 'How many chunks the projection had emitted when the snapshot was taken.',
          state: 'The projector state.',
        },
      },
      {
        name: 'StoreCoverage',
        summary: 'How far a projection’s message entries are complete.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          rowCursor: 'The highest row whose message entries are complete.',
        },
      },
      {
        name: 'StoreSnapshotQuery',
        summary: 'A snapshot key: stream, fingerprint, row cursor and chunk position.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          rowCursor: 'The row cursor.',
          position: 'The chunk position.',
        },
      },
      {
        name: 'StoreLatestSnapshotQuery',
        summary: 'The newest snapshot for a stream and projection at or before a row cursor.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          atOrBeforeRow: 'The highest row cursor to accept.',
        },
      },
      {
        name: 'StoreMessageEntry',
        summary:
          'One message the projection drew, so a reload can find the last few without reading the log.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          messageId: 'The AI SDK message id.',
          rowCursor: 'The last row before the message began.',
          position: 'The chunk position of its start.',
          chunkCount: 'How many chunks preceded it.',
        },
      },
      {
        name: 'StoreMessageQuery',
        summary: 'A message page: the newest `limit` entries, or the ones before a message id.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          limit: 'At most this many entries.',
          before: 'Return entries that began before this message id.',
        },
      },
      {
        name: 'StoreMessageAtQuery',
        summary: 'One message entry by id, for the boundary a scroll-back page stops at.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash.',
          messageId: 'The AI SDK message id.',
        },
      },
      {
        name: 'StoreCapabilities',
        summary: 'What a store can answer beyond append and read.',
        members: {
          snapshots: 'It keeps snapshots.',
          messages: 'It keeps message entries.',
          coverage: 'It keeps the coverage cursor.',
          head: 'It answers `head`.',
        },
      },
      {
        name: 'capabilitiesOf',
        summary: 'Read a store’s optional capabilities.',
        members: { store: 'The store to inspect.' },
      },
      {
        name: 'headOf',
        summary: 'A store’s head cursor, using `read` when the store keeps no separate head call.',
        members: {
          store: 'The store.',
          streamId: 'The stream.',
          args: 'The store and the stream.',
        },
      },
      {
        name: 'allRowsOf',
        summary: 'Read every row after a cursor, one page at a time, until the store head.',
        members: {
          args: 'The store, the stream and the first cursor.',
          store: 'The store.',
          streamId: 'The stream.',
          after: 'The first cursor.',
          limit: 'Rows per page. Defaults to 1000.',
        },
      },
      {
        name: 'memoryEventStore',
        summary:
          'The in-memory stream store, for tests and examples. It has every capability and loses its rows when the process exits.',
      },
      {
        name: 'countingEventStore',
        summary:
          'Wrap a store and count the rows and index entries its operations touched, for a test of the cost model. A store that reports its examined rows, such as `memoryEventStore`, is counted exactly; for any other adapter it counts the rows each operation returns and one per index lookup, a lower bound that cannot see a scan inside the adapter’s own query.',
        members: { inner: 'The store to wrap.' },
      },
      {
        name: 'sqlEventStore',
        summary:
          'A stream store over one `query(sql, params)` function, for Postgres, MySQL and SQLite. Prisma `$queryRawUnsafe`, Drizzle, Neon, PlanetScale, Turso and D1 plug in without a new adapter.',
        members: {
          options: 'The query function, dialect and optional table prefix.',
          query: 'Run one statement and return its rows.',
          dialect: 'The SQL dialect.',
          tablePrefix: 'A prefix for the three tables. Defaults to `atlas_sdk_stream_`.',
          createTables:
            'Create the tables and indexes on first use. Set `false` when a migration owns them and the role has no CREATE privilege. Defaults to `true`.',
        },
      },
      {
        name: 'eventStoreSchema',
        summary:
          'The DDL the SQL stores create, for a migration that owns the tables. The same statements the store runs, with `CREATE INDEX IF NOT EXISTS` on Postgres and SQLite and the plain form on MySQL. Run them in order; the tables need no data of their own.',
        members: {
          options: 'The dialect and the optional table prefix.',
          dialect: 'The dialect, which decides the index form.',
          tablePrefix: 'The same prefix the store gets. Defaults to `atlas_sdk_stream_`.',
        },
      },
      {
        name: 'EventStoreSchemaOptions',
        summary: 'The dialect and an optional table prefix.',
        members: {
          dialect: 'The SQL dialect.',
          tablePrefix: 'The table prefix.',
        },
      },
      {
        name: 'SqlRunner',
        summary: 'One query function: SQL and parameters in, rows out.',
      },
      {
        name: 'ESqlDialect',
        summary:
          'The placeholder and conflict syntax: `ESqlDialect.Postgres`, `Mysql` or `Sqlite`.',
        members: {
          Postgres: '`$1` placeholders, `ON CONFLICT DO NOTHING` and `RETURNING`.',
          Mysql: '`?` placeholders and `ON DUPLICATE KEY UPDATE`.',
          Sqlite: '`?` placeholders and `ON CONFLICT DO NOTHING`.',
        },
      },
      {
        name: 'SqlValue',
        summary: 'A parameter value: string, number or null.',
      },
      {
        name: 'SqlEventStoreOptions',
        summary:
          'The query function, dialect, optional table prefix and whether to create the tables.',
        members: {
          query: 'Run one statement.',
          dialect: 'The SQL dialect.',
          tablePrefix: 'The table prefix.',
          createTables: 'Whether the store creates its tables on first use. Defaults to `true`.',
        },
      },
      {
        name: 'kvEventStore',
        summary:
          'A stream store over `get`, `set` and `list`, for Redis, Upstash, Vercel KV, Cloudflare KV and Durable Objects. A batch is deduped before it allocates, and a row is reserved before it is written, so one writer per stream keeps the cursors dense; the durable sink already keeps one.',
        members: {
          options: 'The KV client and the key prefix.',
          client: 'The KV client.',
          prefix: 'A key prefix. Defaults to `atlas-stream`.',
        },
      },
      {
        name: 'KvEventStoreClient',
        summary: 'The three KV operations the store needs.',
        members: {
          get: 'Read a key.',
          set: 'Write a key.',
          list: 'List keys under a prefix in order.',
        },
      },
      {
        name: 'KvEventStoreOptions',
        summary: 'The KV client and an optional key prefix.',
        members: { client: 'The client.', prefix: 'The key prefix.' },
      },
    ],
  },
]

const REMOTE_STORE_NAMES = new Set([
  'RemoteEventStore',
  'StoreRow',
  'StoreAppendArgs',
  'StoreAppendResult',
  'StoreReadArgs',
  'StoreReadResult',
  'StoreSnapshot',
  'StoreSnapshotQuery',
  'StoreLatestSnapshotQuery',
  'StoreMessageEntry',
  'StoreMessageQuery',
  'StoreMessageAtQuery',
  'StoreCoverage',
  'StoreCapabilities',
  'capabilitiesOf',
  'allRowsOf',
  'memoryEventStore',
  'countingEventStore',
])

/** The store entries the remote entry point exports, for its reference page. */
export const remoteStoreGroups: readonly ReferenceGroupProse[] = streamStoreGroups.map((group) => ({
  ...group,
  entries: group.entries.filter((entry) => REMOTE_STORE_NAMES.has(entry.name)),
}))

/** The store entry point's own exports: the SQL and KV adapters, which the remote entry does not re-export. */
export const subpathStoreGroups: readonly ReferenceGroupProse[] = streamStoreGroups.map(
  (group) => ({
    ...group,
    entries: group.entries.filter((entry) => !REMOTE_STORE_NAMES.has(entry.name)),
  }),
)
