import type { EventPolicy } from '../event-policy'
import type { Redact } from '../redact'
import type { EventTruncationOptions } from '../truncate'
import type { RemoteAuth, DurableLogRow, RemoteFetch } from './types'

export type DurableEventSinkOptions = RemoteAuth &
  EventTruncationOptions & {
    /** The absolute URL that receives the batches. */
    url: string
    /** One live stream: a thread id or a run id. */
    streamId: string
    /** The agent whose durable log is the record. Its `history({ after })` rows are what to keep. */
    agent: { history(options?: { after?: number | undefined }): Promise<readonly DurableLogRow[]> }
    /** The `seq` the sink starts after. Defaults to the checkpoint, then the server's high-water. */
    startCursor?: number | undefined
    /** Ask the server's store for the highest `seq` it holds, so a wiped VM resends nothing. */
    highWater?: (() => Promise<number | undefined>) | undefined
    /** Keep the acknowledged cursor across VM restarts. */
    checkpoint?:
      | {
          read(): Promise<number | undefined>
          write(cursor: number): Promise<void>
        }
      | undefined
    /** Withhold, summarise or keep each sensitive field. It applies to a resent row too. */
    policy?: EventPolicy | undefined
    /** Rewrite each row before it is queued. */
    redact?: Redact | undefined
    fetch?: RemoteFetch | undefined
    /** Rows per POST. Defaults to 200. A batch is also split by bytes to fit the receiver. */
    batchSize?: number | undefined
    /** How many bytes of live tail to hold before dropping it. Defaults to 256 KB. */
    maxBufferBytes?: number | undefined
    /** How often to read the log on its own. `0` reads it only on `push`, `flush` and `close`. */
    intervalMs?: number | undefined
    retryDelayMs?: number | undefined
    maxRetryDelayMs?: number | undefined
    /** How long `close()` keeps retrying by default. Defaults to 5 seconds. */
    closeTimeoutMs?: number | undefined
    setTimer?: ((callback: () => void, ms: number) => unknown) | undefined
    clearTimer?: ((handle: unknown) => void) | undefined
    /** Replace the backoff sleep, so a test runs without waiting. */
    wait?: ((ms: number) => Promise<void>) | undefined
  }
