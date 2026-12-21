/** Post an agent's events to one URL in order, with a bounded buffer and retries. */
export { httpEventSink, FLUSH_BYTES, MAX_BUFFER_BYTES, type HttpEventSinkOptions } from './sink'
/** Post the agent's durable log, so a crash or an outage loses no row. */
export { durableEventSink, type DurableEventSinkOptions } from './durable-sink'
/** Recognise and measure a value a sink cut to fit its receiver. */
export { isTruncated, truncationOf, type EventTruncationOptions } from '../truncate'
/** The in-memory meeting point between the sink and its readers. */
export { createEventHub, type AcceptResult, type RemoteEventHub } from './hub'
/** Fetch-style handlers for Next.js, Hono and `Bun.serve`. */
export {
  eventsHandler,
  enqueueHandler,
  remoteHandler,
  MAX_BATCH_BYTES,
  type HandlerAuth,
  type RemoteHandlerOptions,
  type RemoteHandlers,
} from './handlers'
/** The durable receive side: store raw event batches and serve a sandboxed agent's inbox. */
export {
  eventBatchHandler,
  inboxHandler,
  batchRowsOf,
  storedRowsOf,
  type AppendResult,
  type BatchRow,
  type EventBatchHandlerOptions,
  type InboxHandlerOptions,
  type InboxMessage,
} from './server'
/** The read side: stored events followed by an optional live tail. */
export { eventSource, type EventSourceOptions } from './source'
/** A live tail that reads your own store after a cursor, so a restart does not stop it. */
export { storedTail, type StoredTailOptions } from './tail'
/** Derive snapshots and message entries as rows are appended. */
export { appendProjection, type StoreProjectionOptions } from '../vercel/resume-store'
/** Read the last messages or a scroll-back page without reading the whole log. */
export {
  resumePointOfStore,
  messagesBefore,
  type StoreResumePoint,
} from '../vercel/resume-store'
/** One fetch handler that serves a store-backed UI stream, snapshot and live tail included. */
export { resumableRoute, type ResumableRouteOptions } from '../vercel/resume-route'
/** What a client throws when a remote request answers with a status it cannot use. */
export { RemoteHttpError, RemoteStreamEndedError } from './errors'
/** Pull a sandboxed agent's waiting messages into its durable inbox. */
export { pullInbox, type PullInboxOptions, type PullInboxResult } from './inbox'
/** The browser side: follow a run's events, and post a message into its inbox. */
export { remoteEvents, enqueueRemote, type EnqueueResult, type RemoteClientOptions } from './client'
/** A `DefaultChatTransport` that resumes a UI message stream from its SSE `id:` frames. */
export {
  ResumableChatTransport,
  type ResumableChatTransportOptions,
} from './resumable-chat-transport'
export type {
  DurableEventSink,
  DurableLogRow,
  DurableSinkStats,
  EventSink,
  RemoteAuth,
  RemoteBatch,
  RemoteEvent,
  RemoteFetch,
  RemoteStoredEvent,
  SinkStats,
} from './types'
