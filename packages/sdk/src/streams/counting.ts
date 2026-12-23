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

/**
 * A store whose operations count how many rows and index entries they touched, for the cost model.
 * With an adapter that reports `examinedRows` (such as `memoryEventStore`) the count is exact; for
 * any other adapter it counts the rows each operation returns and one per index lookup, a lower
 * bound that cannot see a scan inside the adapter's own query.
 */
export const countingEventStore = (
  inner: RemoteEventStore,
): RemoteEventStore & { rowsRead(): number; resetRowsRead(): void } => {
  let read = 0
  const examined =
    typeof (inner as { examinedRows?: unknown }).examinedRows === 'function'
      ? (inner as unknown as { examinedRows: () => number }).examinedRows
      : undefined
  const measure = async <T>(fn: () => Promise<T>, fallback: (value: T) => number): Promise<T> => {
    const before = examined?.() ?? 0
    const value = await fn()
    read += examined === undefined ? fallback(value) : examined() - before
    return value
  }
  const counted: RemoteEventStore = {
    ...inner,
    append: (args) => inner.append(args),
    read: (args) =>
      measure(
        () => inner.read(args),
        (value) => value.rows.length,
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
              (value) => (value === undefined ? 0 : 1),
            ),
        }),
    ...(inner.latestSnapshot === undefined
      ? {}
      : {
          latestSnapshot: (query: StoreLatestSnapshotQuery) =>
            measure(
              () => inner.latestSnapshot!(query),
              (value) => (value === undefined ? 0 : 1),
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
              (value) => value.length,
            ),
        }),
    ...(inner.messageAt === undefined
      ? {}
      : {
          messageAt: (query: StoreMessageAtQuery) =>
            measure(
              () => inner.messageAt!(query),
              (value) => (value === undefined ? 0 : 1),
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
              (value) => (value === undefined ? 0 : 1),
            ),
        }),
  }
  return Object.assign(counted, { rowsRead: () => read, resetRowsRead: () => (read = 0) })
}
