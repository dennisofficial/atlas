import type { ReferenceGroupProse } from './reference-prose-types'

const runtimeMembers = {
  kind: 'A label for the backend, such as “sqlite” or “postgres”.',
  leaseMs: 'How long a lease lasts before another worker may take it.',
  inspect: 'Reads the thread’s stored rows and lifecycle mark without taking the lease.',
  status: 'Reads the thread’s status by thread id.',
  claim: 'Takes the thread’s lease, or throws `RuntimeBusyError`.',
  load: 'Reads the thread rows in order.',
  enqueue: 'Persists an input without running it. Resolves with its queue id.',
  close: 'Releases the runtime’s connections.',
}

export const storeGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Stores and runtimes',
    intro:
      'A store keeps the thread log. A runtime adds a durable inbox and one writer per thread, so a worker can resume a thread after a restart.',
    entries: [
      {
        name: 'EventStore',
        summary:
          'The thread log the agent reads and appends to. Implement it to keep the log elsewhere.',
        members: {
          load: 'Reads the thread rows in order.',
          append: 'Adds rows to the thread.',
          kind: 'A label for analytics, such as “memory” or “file”.',
        },
      },
      {
        name: 'StoredEvent',
        summary:
          'One stored row: a core event body with its stamp. Treat it as opaque and store it as it is.',
      },
      {
        name: 'inMemoryStore',
        summary:
          'The default store. It keeps each thread in memory and loses it when the process exits.',
      },
      {
        name: 'fileStore',
        summary:
          'Writes one JSONL file per thread. Another agent over the same directory and `threadId` reads prior turns, but there is no durable queue and no exclusive writer.',
        members: {
          directory: 'Where the per-thread JSONL files live.',
        },
      },
      {
        name: 'AgentRuntime',
        summary:
          'A durable inbox with one writer per thread. Pass it as `runtime` instead of `store`.',
        members: {
          kind: 'A label for the backend, such as “sqlite” or “postgres”.',
          leaseMs: 'How long a lease lasts before another worker may take it.',
          inspect: 'Reads the thread’s stored rows and lifecycle mark without taking the lease.',
          claim: 'Takes the thread’s lease, or throws `RuntimeBusyError`.',
          load: 'Reads the thread rows in order.',
          enqueue: 'Persists an input without running it. Resolves with its queue id.',
          close: 'Releases the runtime’s connections.',
        },
      },
      {
        name: 'RuntimeLease',
        summary: 'The lease a claimed thread holds.',
        members: {
          readMark: 'Reads the lifecycle mark the thread was left with.',
          mark: 'Stores the lifecycle mark so a later worker can continue from it.',
          renew: 'Extends the lease. Throws `RuntimeLeaseLostError` when another worker holds it.',
          release: 'Gives the lease up.',
          append: 'Writes events and marks the queue rows they consumed.',
          pending: 'Reads the unconsumed inputs in order.',
          discard: 'Removes queue rows that will not run.',
        },
      },
      {
        name: 'RuntimeInput',
        summary: 'One queued input waiting to run in a thread.',
        members: {
          id: 'The queue id.',
          draft: 'The event the input appends when it runs.',
        },
      },
      {
        name: 'sqliteRuntime',
        summary: 'A SQLite-backed runtime. Needs Bun, or Node 22.13 and later.',
        members: {
          path: 'A database path, or `:memory:`.',
          ...runtimeMembers,
        },
      },
      {
        name: 'postgresRuntime',
        summary: 'A PostgreSQL-backed runtime over a pool you own.',
        members: {
          db: 'A `pg.Pool`, or any object with `query` and `connect`.',
          ...runtimeMembers,
          leaseMs: 'How long a lease lasts. Defaults to the runtime’s own value.',
        },
      },
      {
        name: 'PostgresPool',
        summary: 'The shape `postgresRuntime` needs, so a `pg.Pool` fits without an adapter.',
        members: {
          query:
            'Runs one statement with `$1`-style placeholders and returns its rows and row count.',
          connect:
            'Checks out a client for one transaction. The runtime calls the client’s `release()` after it commits or rolls back.',
        },
      },
      {
        name: 'RuntimeBusyError',
        summary: 'Another worker holds the thread’s lease.',
      },
      {
        name: 'RuntimeLeaseLostError',
        summary: 'The lease expired while this worker held it.',
      },
    ],
  },
]
