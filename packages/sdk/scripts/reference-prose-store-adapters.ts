import type { ReferenceGroupProse } from './reference-prose-types'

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
        summary:
          'A SQL event store on a SQLite file or `:memory:`. Pass `{ path, createTables: false }` when a migration created the tables.',
        members: {
          target: 'The database path, or an object with a path and the create-tables flag.',
        },
      },
      {
        name: 'SqliteEventStoreTarget',
        summary: 'A SQLite path or a `{ path, createTables }` object.',
      },
      {
        name: 'SqliteEventStoreTargetOptions',
        summary: 'The path and whether the store creates its tables.',
        members: {
          path: 'The database path.',
          createTables:
            'Create the tables on first use. Set `false` when a migration owns them. Defaults to `true`.',
        },
      },
    ],
  },
]

export const postgresStoreGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Postgres stream store',
    intro:
      'A stream store on Postgres, on the same pool shape `postgresRuntime` takes. It owns four tables and creates them on first use. Pass `createTables: false` when a migration created them and the app role has no CREATE privilege on the schema.',
    entries: [
      {
        name: 'postgresEventStore',
        summary:
          'A SQL event store on a Postgres pool. Leave `createTables` on for a pool that owns the schema, and turn it off when a migration created the tables.',
        members: {
          options: 'The Postgres pool, the table prefix and the create-tables flag.',
          db: 'The pool.',
          tablePrefix: 'The table prefix.',
          createTables:
            'Create the tables on first use. Set `false` when a migration owns them. Defaults to `true`.',
        },
      },
      {
        name: 'PostgresEventStoreOptions',
        summary: 'The pool, an optional table prefix and whether the store creates its tables.',
        members: {
          db: 'A `query(text, values)` pool.',
          tablePrefix: 'The prefix for the four tables.',
          createTables: 'Whether the store creates its tables on first use.',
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
