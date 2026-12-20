/** One agent event on the wire. Only `type` is read, so a copy from another entry point fits. */
export type RemoteEvent = {
  type: string
  /** The durable row id, when the event comes from the agent's log. A resend keeps it. */
  id?: string | undefined
  /** Set on a `stream-error`: why a reader stopped. */
  message?: string | undefined
  /** Set on a `stream-error`: how many events the reader missed. */
  dropped?: number | undefined
  /** Set on a `stream-error` that stands in for a withheld log row: that row's log seq. */
  seq?: number | undefined
  /** Set on an `{ type: 'event' }` envelope: the agent row it carries. */
  event?: RemoteEvent | undefined
  /** Set on a live `chunk`, `step-start`, `step-end` or `tool-output`: the step it belongs to. */
  key?: unknown
  /** Set on a live `chunk`: the chunk itself. */
  chunk?: unknown
  /** Set on a live `tool-output`: the tool call, stream and text. */
  output?: unknown
  /** Set on a `turn-end`: how the turn ended. */
  outcome?: unknown
  /** Set on a `step-end`: why the step ended. */
  reason?: unknown
}

/** One event with the position the consumer's store gave it, so a reader can resume there. */
export type RemoteStoredEvent = {
  /** A number that only grows in the order the store ingested the events. */
  cursor: number
  event: RemoteEvent
}

/** A `fetch` implementation. A runtime's own `fetch` fits, extra properties and all. */
export type RemoteFetch = (
  input: string | URL | Request,
  init?: RequestInit | undefined,
) => Promise<Response>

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

/** One row of the agent's durable log: what a sink needs to read and send it. */
export type DurableLogRow = {
  type: string
  /** The row's position in the thread. The sink's cursor is the last one the server accepted. */
  seq: number
  /** The row id, which the server dedups a resend on. */
  id?: string | undefined
}

export type DurableSinkStats = SinkStats & {
  /** The `seq` of the last durable row the server accepted. */
  cursor: number
  /** Durable rows the log holds after the cursor, which the sink has not sent yet. */
  pending: number
}

/**
 * A sink that sends the agent's durable log: it resends every row after a crash or an outage, and
 * the server dedups on the row id.
 */
export type DurableEventSink = {
  /** Hand it an agent event. The durable rows come from the log; the rest is a best-effort tail. */
  push(event: RemoteEvent): void
  /** Send the log and the queued tail now. */
  flush(): Promise<void>
  /** Send the tail, then stop retrying after `timeoutMs`. What is still unsent is in `stats()`. */
  close(options?: { timeoutMs?: number | undefined }): Promise<void>
  stats(): DurableSinkStats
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
