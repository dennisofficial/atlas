import type { ReferenceGroupProse } from './reference-prose-types'

const runtimeMembers = {
  kind: 'A label for the backend, such as “sqlite” or “postgres”.',
  leaseMs: 'How long a lease lasts before another worker may take it.',
  features: 'The optional guarantees this runtime keeps: idempotency keys and recovery discovery.',
  inspect: 'Reads the thread’s stored rows and lifecycle mark without taking the lease.',
  status: 'Reads the thread’s status by thread id, without taking the lease.',
  discover: 'Lists threads with unfinished work and no live owner, in thread id order.',
  readOutput:
    'Reads the output a settled, successful turn stored, and validates it against the schema. Without `runId` it reads the thread’s current completed run, and only when no input is queued and no worker holds the lease; with `runId` it reads that run. Resolves `undefined` when no such output is stored, and throws `SdkOutputError` when the stored result fails the schema.',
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
          features:
            'Optional. Declares the guarantees this runtime keeps, so the agent can refuse a call it cannot honor.',
          inspect: 'Reads the thread’s stored rows and lifecycle mark without taking the lease.',
          discover:
            'Optional. Lists threads with unfinished work and no live owner, in thread id order.',
          claim: 'Takes the thread’s lease, or throws `RuntimeBusyError`.',
          load: 'Reads the thread rows in order.',
          enqueue: 'Persists an input without running it. Resolves with its queue id.',
          jobs: 'Optional. Records one durable result per job id, so a retried step returns the first result. Both SQL runtimes carry one.',
          checkpoint:
            'Optional. Durable key/value rows beside the log, such as the cursor a durable sink has acknowledged. A wiped log loses them with it.',
          close: 'Releases the runtime’s connections.',
        },
      },
      {
        name: 'RuntimeCheckpoint',
        summary:
          'A runtime’s own durable key/value rows. The durable sink keeps its acknowledged cursor here, so it travels with the log.',
        members: {
          read: 'Reads a row by thread and key.',
          write: 'Writes a row by thread and key.',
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
        name: 'ObservableRuntime',
        summary:
          'An `AgentRuntime` that also reads thread status, lists threads ready for recovery and reads a stored output, all without taking the lease. Both SQL factories return one.',
        members: runtimeMembers,
      },
      {
        name: 'EnqueueArgs',
        summary:
          'What `runtime.enqueue` receives: one input for one thread, and the optional key that makes a repeated delivery safe.',
        members: {
          threadId: 'The thread the input belongs to.',
          draft: 'The event the input appends when a worker runs it.',
          idempotencyKey:
            'A producer-chosen key. A repeat with the same payload returns the first queue id, and a repeat with a different payload throws `IdempotencyConflictError`.',
        },
      },
      {
        name: 'RuntimeFeatures',
        summary:
          'The optional guarantees a runtime declares through `features`. A promise it leaves out is not kept, and a call that needs it rejects with `RuntimeCapabilityError`.',
        members: {
          idempotencyKey:
            '`enqueue` honors an `idempotencyKey` and returns the original receipt on a repeat.',
          discovery: '`discover` lists threads that are ready for recovery.',
        },
      },
      {
        name: 'DiscoveryQuery',
        summary: 'What `runtime.discover` accepts.',
        members: {
          limit:
            'The most threads to examine in one page. Defaults to 50, and the SQL runtimes cap it at 500.',
          after:
            'A `next` cursor from an earlier page. The scan resumes after it, in thread id order.',
        },
      },
      {
        name: 'DiscoveredThread',
        summary: 'One thread a discovery page lists.',
        members: {
          threadId: 'The thread with unfinished work and no live owner.',
          status: 'Its status, as `runtime.status` reads it.',
        },
      },
      {
        name: 'DiscoveryPage',
        summary: 'One page of the discovery scan.',
        members: {
          threads: 'The recoverable threads this page found, in thread id order.',
          next: 'Pass back as `after` to read the next page. Absent when the scan is exhausted.',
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
      {
        name: 'IdempotencyConflictError',
        summary: 'An idempotency key was reused on a thread with a different payload.',
        members: {
          threadId: 'The thread the key was used on.',
          idempotencyKey: 'The key that was reused with a different payload.',
        },
      },
      {
        name: 'RuntimeCapabilityError',
        summary:
          'The runtime does not keep the guarantee the call needs, such as an idempotency key on a store.',
        members: {
          capability: 'The guarantee the call needed, as the message names it.',
        },
      },
      {
        name: 'JobLedger',
        summary:
          'The durable record of the jobs a runtime ran. `begin` returns the record an earlier attempt wrote, `settle` stores a result, and `read` returns one record.',
        members: {
          begin:
            'Records the job’s plan, the thread sequence it started from and the inbox id a turn with no input consumed, or returns the record a previous attempt wrote.',
          settle: 'Stores the job’s terminal result.',
          read: 'Reads one job record, or `undefined` when it was never begun.',
        },
      },
      {
        name: 'JobRecord',
        summary: 'One job a runtime recorded.',
        members: {
          jobId: 'The id its producer derived.',
          plan: 'A serialized description of the work, so a repeat with other work is refused.',
          fromSeq: 'The thread’s committed event sequence when the job first began.',
          inboxThrough:
            'The highest inbox id the job’s own turn consumed, when it supplied no input.',
          result: 'The terminal result, once the job finished.',
        },
      },
      {
        name: 'JobConflictError',
        summary:
          'A job id arrived with work that differs from the plan its first attempt recorded.',
        members: {
          jobId: 'The id that was reused for other work.',
        },
      },
    ],
  },
]
