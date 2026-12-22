import type {
  RemoteEventStore,
  StoreCoverage,
  StoreLatestSnapshotQuery,
  StoreMessageAtQuery,
  StoreMessageEntry,
  StoreMessageQuery,
  StoreSnapshot,
  StoreSnapshotQuery,
} from './port'

/** A store whose operations count how many rows and index entries they touched, for the cost model. */
export const countingEventStore = (
  inner: RemoteEventStore,
): RemoteEventStore & { rowsRead(): number; resetRowsRead(): void } => {
  let read = 0
  const examined =
    typeof (inner as { examinedRows?: unknown }).examinedRows === 'function'
      ? (inner as unknown as { examinedRows: () => number }).examinedRows
      : undefined
  const measure = async <T>(fn: () => Promise<T>, fallback: () => number): Promise<T> => {
    const before = examined?.() ?? 0
    const value = await fn()
    read += examined === undefined ? fallback() : examined() - before
    return value
  }
  const counted: RemoteEventStore = {
    ...inner,
    append: (args) => inner.append(args),
    read: (args) =>
      measure(
        () => inner.read(args),
        () => args.limit ?? 1000,
      ),
    ...(inner.head === undefined
      ? {}
      : { head: (args: { streamId: string }) => inner.head!(args) }),
    ...(inner.putSnapshot === undefined
      ? {}
      : { putSnapshot: (snapshot: StoreSnapshot) => inner.putSnapshot!(snapshot) }),
    ...(inner.snapshotAt === undefined
      ? {}
      : {
          snapshotAt: (query: StoreSnapshotQuery) =>
            measure(
              () => inner.snapshotAt!(query),
              () => 1,
            ),
        }),
    ...(inner.latestSnapshot === undefined
      ? {}
      : {
          latestSnapshot: (query: StoreLatestSnapshotQuery) =>
            measure(
              () => inner.latestSnapshot!(query),
              () => 1,
            ),
        }),
    ...(inner.putMessage === undefined
      ? {}
      : { putMessage: (entry: StoreMessageEntry) => inner.putMessage!(entry) }),
    ...(inner.messages === undefined
      ? {}
      : {
          messages: (query: StoreMessageQuery) =>
            measure(
              () => inner.messages!(query),
              () => query.limit,
            ),
        }),
    ...(inner.messageAt === undefined
      ? {}
      : {
          messageAt: (query: StoreMessageAtQuery) =>
            measure(
              () => inner.messageAt!(query),
              () => 1,
            ),
        }),
    ...(inner.putCoverage === undefined
      ? {}
      : { putCoverage: (coverage: StoreCoverage) => inner.putCoverage!(coverage) }),
    ...(inner.coverage === undefined
      ? {}
      : {
          coverage: (args: { streamId: string; fingerprint: string }) =>
            measure(
              () => inner.coverage!(args),
              () => 1,
            ),
        }),
  }
  return Object.assign(counted, { rowsRead: () => read, resetRowsRead: () => (read = 0) })
}
