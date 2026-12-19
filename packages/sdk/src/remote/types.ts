/** One agent event on the wire. Only `type` is read, so a copy from another entry point fits. */
export type RemoteEvent = {
  type: string
  /** Set on a `stream-error`: why a reader stopped. */
  message?: string | undefined
  /** Set on a `stream-error`: how many events the reader missed. */
  dropped?: number | undefined
}

export type RemoteBatch = {
  /** One live stream: a thread id or a run id. The receiver keeps a cursor per stream. */
  streamId: string
  /** One producer run. A restarted producer gets a new epoch, so its batch numbers start again. */
  epoch?: string | undefined
  /** A batch number within the epoch. A retried batch keeps its number, so the receiver drops it. */
  seq: number
  events: readonly RemoteEvent[]
  /** Events the sender dropped to bound its buffer, before this batch. */
  dropped?: number | undefined
}

export type SinkStats = {
  batches: number
  events: number
  failed: number
  dropped: number
}

export type EventSink = {
  push(event: RemoteEvent): void
  /** Send what is queued, wait for the last post, and stop. */
  close(): Promise<void>
  stats(): SinkStats
}

import type { Redact } from '../redact'

export type RemoteAuth = {
  /** A bearer token, sent as `Authorization: Bearer <token>`. */
  token?: string | undefined
  /** Extra headers to send, evaluated per request. */
  headers?: (() => Record<string, string> | Promise<Record<string, string>>) | undefined
}

export type RemoteEgress = {
  /** Rewrite an event before it leaves the process. */
  redact?: Redact | undefined
}
