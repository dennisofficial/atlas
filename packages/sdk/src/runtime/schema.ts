export const RUNTIME_TABLE = {
  thread: 'atlas_sdk_runtime_thread',
  event: 'atlas_sdk_runtime_event',
  inbox: 'atlas_sdk_runtime_inbox',
  lease: 'atlas_sdk_runtime_lease',
  lifecycle: 'atlas_sdk_runtime_lifecycle',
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
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.lease} (
    thread_id TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ${RUNTIME_TABLE.lifecycle} (
    thread_id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL DEFAULT 0,
    mark TEXT NOT NULL
  )`,
]
