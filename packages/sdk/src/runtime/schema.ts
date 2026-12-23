export const RUNTIME_TABLE = {
  thread: 'atlas_sdk_runtime_thread',
  event: 'atlas_sdk_runtime_event',
  inbox: 'atlas_sdk_runtime_inbox',
  inboxKey: 'atlas_sdk_runtime_inbox_key',
  lease: 'atlas_sdk_runtime_lease',
  output: 'atlas_sdk_runtime_output',
  lifecycle: 'atlas_sdk_runtime_lifecycle',
  job: 'atlas_sdk_runtime_job',
  jobBoundary: 'atlas_sdk_runtime_job_boundary',
  checkpoint: 'atlas_sdk_runtime_checkpoint',
} as const

export const RUNTIME_SCHEMA: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.thread} (
    thread_id TEXT PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0,
    next_inbox INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.event} (
    thread_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY (thread_id, seq)
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.inbox} (
    thread_id TEXT NOT NULL,
    id INTEGER NOT NULL,
    body TEXT NOT NULL,
    consumed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (thread_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.inboxKey} (
    thread_id TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    inbox_id INTEGER NOT NULL,
    PRIMARY KEY (thread_id, idempotency_key)
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.lease} (
    thread_id TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.output} (
    thread_id TEXT NOT NULL,
    run_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    PRIMARY KEY (thread_id, run_id)
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.lifecycle} (
    thread_id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL DEFAULT 0,
    mark TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.job} (
    job_id TEXT PRIMARY KEY,
    plan TEXT NOT NULL,
    from_seq BIGINT NOT NULL,
    result TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.jobBoundary} (
    job_id TEXT PRIMARY KEY,
    inbox_through BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.checkpoint} (
    thread_id TEXT NOT NULL,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (thread_id, name)
  )`,
]
