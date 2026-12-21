import type { ReferenceGroupProse } from './reference-prose-types'

const storeMembers = {
  append: 'Append rows with a monotonic cursor. Dedup on `(streamId, row id)`.',
  read: 'Read rows after a cursor, oldest first, with a limit.',
  head: 'The highest cursor the store holds for a stream, or `0`.',
  putSnapshot: 'Store a projector snapshot at a message start.',
  snapshotAt: 'Read the snapshot for one row cursor and chunk position.',
  latestSnapshot: 'Read the newest snapshot at or before a row cursor.',
  putMessage: 'Store one message entry in projection order.',
  messages: 'Read message entries, newest last, optionally before a message id.',
}

export const streamStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Stream stores',
    intro:
      'A stream store keeps a finished UI stream so a page can resume it after a reload or a dropped connection. The port is small enough for any database, KV or object store: append rows with a cursor, read after a cursor, and optionally keep snapshots and message entries. Every fast path above it lives in the SDK, so every adapter behaves the same. A store without the optional methods still works and reads the whole log, which is the behaviour before snapshots.',
    entries: [
      {
        name: 'RemoteEventStore',
        summary:
          'The store port: `append`, `read`, and optional `head`, `putSnapshot`, `snapshotAt`, `latestSnapshot`, `putMessage` and `messages`. Implement it to keep a stream anywhere.',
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
          'A projector snapshot at a message start, with the row cursor and chunk position it belongs to. Treat `state` as opaque.',
        members: {
          streamId: 'The stream.',
          fingerprint: 'The projection hash the snapshot was taken for.',
          rowCursor: 'The last row the snapshot covers. A resume reads rows after it.',
          position: 'The chunk position of the message that begins here.',
          chunkCount: 'How many chunks the projection had emitted when the snapshot was taken.',
          state: 'The projector state.',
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
        name: 'StoreCapabilities',
        summary: 'What a store can answer beyond append and read.',
        members: {
          snapshots: 'It keeps snapshots.',
          messages: 'It keeps message entries.',
          head: 'It answers `head`.',
        },
      },
      {
        name: 'capabilitiesOf',
        summary: 'Read a store’s optional capabilities.',
        members: { store: 'The store to inspect.' },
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
          'Wrap a store and count the rows its reads returned, for a test of the cost model.',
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
          tablePrefix: 'A prefix for the four tables. Defaults to `atlas_sdk_stream_`.',
        },
      },
      {
        name: 'SqlRunner',
        summary: 'One query function: SQL and parameters in, rows out.',
      },
      {
        name: 'SqlDialect',
        summary: 'The placeholder and conflict syntax: `postgres`, `mysql` or `sqlite`.',
      },
      {
        name: 'SqlValue',
        summary: 'A parameter value: string, number or null.',
      },
      {
        name: 'SqlEventStoreOptions',
        summary: 'The query function, dialect and optional table prefix.',
        members: {
          query: 'Run one statement.',
          dialect: 'The SQL dialect.',
          tablePrefix: 'The table prefix.',
        },
      },
      {
        name: 'kvEventStore',
        summary:
          'A stream store over `get`, `set` and `list`, for Redis, Upstash, Vercel KV, Cloudflare KV and Durable Objects. Cursor allocation is read-modify-write, so keep one writer per stream, which the durable sink already does.',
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

export const resumeStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Resuming from a store',
    intro:
      'These helpers sit above `RemoteEventStore`: append with snapshots, serve the stream in one call, and read the last messages or a scroll-back page without reading the whole log.',
    entries: [
      {
        name: 'appendProjection',
        summary:
          'Append rows to a store and derive the snapshots and message entries the fast paths read. Call it from an append callback that does not use `eventBatchHandler({ store })`.',
        members: {
          args: 'The store, the stream, the rows and the projection.',
          store: 'The store.',
          streamId: 'The stream.',
          rows: 'The rows to append, with their ids.',
          options: 'The projection the snapshots are for. Pass the same options as the route.',
        },
      },
      {
        name: 'StoreProjectionOptions',
        summary: 'The UI stream options plus an optional `projectionKey`.',
        members: {
          projectionKey: 'A string that changes when your own function changes.',
          options: 'The UI stream options.',
        },
      },
      {
        name: 'resumePointOfStore',
        summary:
          'The last `last` messages and the resume token of the last one, read from the message index and the snapshot of the oldest returned message.',
        members: {
          args: 'The store, the stream, how many messages and the projection.',
          store: 'The store.',
          streamId: 'The stream.',
          last: 'How many messages to return.',
          options: 'The projection options.',
        },
      },
      {
        name: 'StoreResumePoint',
        summary: 'The messages a reload draws and the token its page sends back.',
        members: {
          messages: 'The last messages.',
          resumeFrom: 'The token of the last message start.',
        },
      },
      {
        name: 'messagesBefore',
        summary: 'The `limit` messages before a message id, for scrolling back.',
        members: {
          args: 'The store, the stream, the message to page before, the page size and the projection.',
          store: 'The store.',
          streamId: 'The stream.',
          before: 'The first message you already show.',
          limit: 'How many messages to return.',
          options: 'The projection options.',
        },
      },
      {
        name: 'resumableRoute',
        summary:
          'One fetch handler for a store-backed UI stream: read the token, restore the message snapshot, read the rows after it and follow the store for the live tail.',
        members: {
          store: 'The store.',
          streamId: 'The stream.',
          options: 'The projection options.',
          signal: 'Ends the live tail. Defaults to the request signal.',
          limit: 'Rows per read. Defaults to 1000.',
          tailIntervalMs: 'How long the tail waits on a quiet store. Defaults to 1000 ms.',
          follow: 'Follow the store after the rows it holds now. Defaults to `true`.',
        },
      },
      {
        name: 'ResumableRouteOptions',
        summary: 'The store, the stream, the projection options and the tail settings.',
        members: {
          store: 'The store.',
          streamId: 'The stream.',
          options: 'The projection options.',
          signal: 'Ends the live tail.',
          limit: 'Rows per read.',
          tailIntervalMs: 'How long the tail waits on a quiet store.',
          follow: 'Follow the store after the rows it holds now.',
        },
      },
    ],
  },
]

export const sqliteStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'SQLite stream store',
    intro:
      'A stream store on `bun:sqlite`, in its own entry point so a browser bundle never imports the binding. It owns four tables and creates them on first use. The tables hold rows, the per-stream cursor head, projector snapshots and message entries. A store on `:memory:` is for tests; a file path keeps the rows across a process restart, and two runtimes that name the same file serialise their statements. The adapter is a thin wrapper over `sqlEventStore`, so it answers the same `RemoteEventStore` contract: append with a monotonic cursor and dedup on the row id, read after a cursor, and the optional snapshot and message operations. Because `bun:sqlite` is a Bun API, import this entry point only in a Bun process, and import `sqliteRuntime` rather than this store from a browser bundle.',
    entries: [
      {
        name: 'sqliteEventStore',
        summary: 'A SQL event store on a SQLite file or `:memory:`.',
        members: {
          target: 'The database path, or an object with a path.',
        },
      },
      {
        name: 'SqliteEventStoreTarget',
        summary: 'A SQLite path or `{ path }`.',
      },
    ],
  },
]

export const postgresStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Postgres stream store',
    intro:
      'A stream store on Postgres, on the same pool shape `postgresRuntime` takes. It owns four tables and creates them on first use.',
    entries: [
      {
        name: 'postgresEventStore',
        summary: 'A SQL event store on a Postgres pool.',
        members: {
          options: 'The Postgres pool and the table prefix.',
          db: 'The pool.',
          tablePrefix: 'The table prefix.',
        },
      },
      {
        name: 'PostgresEventStoreOptions',
        summary: 'The pool and an optional table prefix.',
        members: {
          db: 'A `query(text, values)` pool.',
          tablePrefix: 'The prefix for the four tables.',
        },
      },
      {
        name: 'PostgresEventStorePool',
        summary: 'The pool shape: `query(text, values)` answering `{ rows }`.',
        members: { query: 'Run one statement and return its rows.' },
      },
    ],
  },
]
