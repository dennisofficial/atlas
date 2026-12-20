import type { RemoteStoredEvent } from './types'

const DEFAULT_INTERVAL_MS = 1000

export type StoredTailOptions = {
  /** The rows your store holds after `after`, oldest first. The tail reads it again on every poll. */
  read: (after: number) => readonly RemoteStoredEvent[] | Promise<readonly RemoteStoredEvent[]>
  /** How long to wait before reading again when the store had nothing new. Defaults to 1000 ms. */
  intervalMs?: number | undefined
  /** Ends the tail, for example on the request's abort signal. */
  signal?: AbortSignal | undefined
  /** Replace the wait between reads, for tests. */
  wait?: ((ms: number) => Promise<void>) | undefined
}

const waitOn = (args: { ms: number; signal?: AbortSignal | undefined }): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer)
      args.signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, args.ms)
    args.signal?.addEventListener('abort', done, { once: true })
  })

/**
 * A live tail that reads your own store after a cursor, so it keeps working after the server
 * restarts and on every request of a serverless deployment. Pass it as `eventSource`'s `live`:
 * `live: storedTail({ read: (after) => rowsAfter(streamId, after), signal: request.signal })`.
 */
export const storedTail = (
  options: StoredTailOptions,
): ((after: number) => AsyncGenerator<RemoteStoredEvent>) => {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const wait = options.wait ?? ((ms: number) => waitOn({ ms, signal: options.signal }))
  const aborted = (): boolean => options.signal?.aborted === true

  return async function* tail(after: number): AsyncGenerator<RemoteStoredEvent> {
    let cursor = after
    for (;;) {
      if (aborted()) return
      const rows = await options.read(cursor)
      let fresh = 0
      for (const row of rows) {
        if (row.cursor <= cursor) continue
        cursor = row.cursor
        fresh += 1
        yield row
      }
      if (aborted()) return
      if (fresh === 0) await wait(intervalMs)
    }
  }
}
