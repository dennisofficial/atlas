import type { ReferenceGroupProse } from './reference-prose-types'

import { authMembers } from './reference-prose-auth'
export const remoteGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Remote events',
    intro:
      'Run the agent in one process and draw it in another. `httpEventSink` posts the agent’s events to a URL; `remoteHandler` receives them and serves them back as Server-Sent Events; `remoteEvents` follows that stream in the browser and `enqueueRemote` posts a message into the run’s inbox. When the loop runs in a sandbox, `eventBatchHandler` and `inboxHandler` store the events and the inbox in your database, `eventSource` projects them, and `pullInbox` delivers the waiting messages into the agent.',
    entries: [
      {
        name: 'RemoteEvent',
        summary:
          'One agent event on the wire. Only `type` is read, so a copy from another entry point fits.',
        members: {
          id: 'The durable row id, when the event comes from the agent’s log. A resend keeps it.',
          type: 'The event kind.',
          seq: 'Set on a `stream-error` that stands in for a withheld log row: that row’s log `seq`, which a whole-log resend dedups on.',
        },
      },
      {
        name: 'RemoteBatch',
        summary: 'One ordered batch of events for one live stream.',
        members: {
          streamId: 'One live stream: a thread id or a run id.',
          epoch:
            'One producer run. A restarted producer gets a new epoch, so its batch numbers start again.',
          seq: 'A batch number within the epoch. A retried batch keeps its number, so the receiver can drop a duplicate.',
          events: 'The events in the batch.',
          dropped: 'Events the sender dropped to bound its buffer, before this batch.',
        },
      },
      {
        name: 'AppendResult',
        summary:
          'What an append callback stored: `stored` for a new batch, `duplicate` for one it already has, `declined` for a batch it deliberately did not store, or an object with `stored`, an optional `duplicate` and the cursor of the last stored event. Only `stored` and `duplicate` let a sink advance its cursor.',
      },
      {
        name: 'EventBatchHandlerOptions',
        summary: 'What `eventBatchHandler` needs: the auth and the append callback.',
        members: {
          ...authMembers,
          append:
            'Write one batch. Key the rows on `(streamId, row id)` from `batchRowsOf`, so a resent row is a duplicate instead of a second row. Return `duplicate` for a row the store already has, which lets the sink advance; a `{ stored: false }` decline keeps the sink retrying.',
        },
      },
      {
        name: 'eventBatchHandler',
        summary:
          'A fetch handler that stores event batches in your database, for a sandbox that owns the loop. It validates and size-limits a batch like `eventsHandler`, and answers `{ stored }`: `true` for a new batch, `{ stored: false, duplicate: true }` for a verified duplicate, `{ stored: false, duplicate: false }` for a declined batch, with the cursor when `append` returns one.',
        members: { options: 'The auth and the append callback.' },
      },
      {
        name: 'InboxMessage',
        summary: 'One message that waits for a sandboxed agent, in the lane it arrived on.',
        members: {
          id: 'The stored message id, which is also the idempotency key the pull enqueues with.',
          text: 'The message text.',
          lane: 'The lane to deliver the message on. Defaults to the operator lane.',
          from: 'The sender a bridged message names, such as a Slack user or a GitHub login.',
        },
      },
      {
        name: 'InboxHandlerOptions',
        summary: 'What `inboxHandler` needs: the auth, the waiting list and the ack.',
        members: {
          ...authMembers,
          pending: 'Every message for a stream that no pull has acked yet, oldest first.',
          ack: 'Mark messages as delivered. Return how many the store removed.',
        },
      },
      {
        name: 'inboxHandler',
        summary:
          'A fetch handler for a server that keeps a sandboxed agent’s inbox: `GET ?stream=<id>` answers what waits, and `POST { streamId, ids }` acks what the sandbox accepted.',
        members: {
          options: 'The auth, the waiting list and the ack.',
        },
      },
      {
        name: 'EventSourceOptions',
        summary: 'What `eventSource` reads: the stored events and an optional live tail.',
        members: {
          stored:
            'The events already stored for a stream, oldest first, each with the store’s ingestion cursor.',
          after: 'The cursor the reader has; the tail starts there when `stored` is empty.',
          live: 'A function from the last stored cursor to events that arrive after it, such as `(after) => remoteEvents({ url, streamId, after })`. An entry at or below the cursor is dropped.',
        },
      },
      {
        name: 'eventSource',
        summary: 'Project stored events, then an optional live tail, for a multi-turn run.',
        members: {
          options: 'The stored events and the live tail.',
        },
      },
      {
        name: 'PullInboxOptions',
        summary: 'What `pullInbox` needs: the inbox URL, the stream and the agent to enqueue into.',
        members: {
          ...authMembers,
          url: 'The absolute URL of `inboxHandler`.',
          streamId: 'The stream whose inbox to read.',
          fetch: 'A fetch implementation. Defaults to the global `fetch`.',
          agent: 'The agent that receives each message in its durable inbox.',
        },
      },
      {
        name: 'PullInboxResult',
        summary: 'What one pull enqueued.',
        members: {
          enqueued: 'How many messages the pull read and enqueued.',
        },
      },
      {
        name: 'pullInbox',
        summary:
          'Read a sandboxed agent’s waiting messages, enqueue each into its durable inbox, then ack them. A message id is the idempotency key, so a repeated pull keeps one inbox row, and a failed ack is not an error: the next pull delivers the same messages and dedups them again.',
        members: {
          options: 'The inbox URL, the stream and the agent.',
        },
      },
      {
        name: 'SinkStats',
        summary: 'What a sink has sent, failed and dropped.',
        members: {
          batches: 'Batches the receiver accepted.',
          events: 'Events the receiver accepted.',
          failed: 'Batches that failed after every retry.',
          dropped: 'Events dropped because the buffer was full.',
        },
      },
      {
        name: 'EventSink',
        summary: 'The sink an agent’s events are pushed into.',
        members: {
          push: 'Queues one event.',
          close: 'Sends what is queued, waits for the last post and stops.',
          stats: 'Reads the counters.',
        },
      },
      {
        name: 'RemoteAuth',
        summary: 'How a sink, handler or client authenticates.',
        members: authMembers,
      },
      {
        name: 'HttpEventSinkOptions',
        summary: 'What `httpEventSink` accepts.',
        members: {
          ...authMembers,
          url: 'The absolute URL that receives the batches.',
          streamId: 'One live stream: a thread id or a run id.',
          redact:
            'Rewrite each event before it is queued. Pass the agent’s own redactor for raw events.',
          policy:
            'Withhold, summarise or keep each sensitive field, then redact, before an event is queued.',
          fetch: 'A fetch implementation. Defaults to the global `fetch`.',
          flushBytes: 'Send once this many bytes are queued. Defaults to 32 KiB.',
          maxBufferBytes: 'Drop new events past this many buffered bytes. Defaults to 256 KiB.',
          intervalMs: 'Send the queue after this long. Defaults to 500 ms.',
          retries: 'Retries per batch. Defaults to 3.',
          retryDelayMs: 'The first retry delay; it doubles each attempt. Defaults to 250 ms.',
          maxStringBytes: 'Cut a string past this many escaped JSON bytes. Defaults to 64 KiB.',
          maxEventBytes: 'Cut an event past this many serialized bytes. Defaults to 256 KiB.',
          setTimer: 'A timer implementation, for tests.',
          clearTimer: 'The matching clear function, for tests.',
        },
      },
      {
        name: 'httpEventSink',
        summary:
          'Post an agent’s events to one URL in order. A slow receiver never blocks the run: the buffer is bounded, a batch is retried with backoff and keeps its number, and an overflow is counted.',
        members: {
          options: 'The URL, the stream and the buffer limits.',
        },
      },
      {
        name: 'FLUSH_BYTES',
        summary: 'The default number of queued bytes that sends a batch: 32 KiB.',
      },
      {
        name: 'MAX_BUFFER_BYTES',
        summary: 'The default cap on buffered bytes before new events are dropped: 256 KiB.',
      },
      {
        name: 'MAX_BATCH_BYTES',
        summary: 'The largest request body a remote handler accepts: 512 KiB.',
      },
      {
        name: 'AcceptResult',
        summary: 'Whether the hub stored a batch or ignored a duplicate: `stored` or `duplicate`.',
      },
      {
        name: 'RemoteEventHub',
        summary: 'The in-memory meeting point between an event sink and its readers.',
        members: {
          accept:
            'Stores one batch. A batch whose number is not newer under its epoch is a duplicate, and so is a row whose id the stream already holds or whose log `seq` is not above the highest stored.',
          subscribe: 'Reads the events of one stream, starting after `after` events.',
          cursor:
            'Counts the events stored for one stream, including the oldest that were dropped.',
          release: 'Forgets one stream once its last reader has gone.',
          close: 'Wakes every reader and ends its stream.',
        },
      },
      {
        name: 'createEventHub',
        summary:
          'An in-memory meeting point between a remote event sink and its readers. It bounds each stream and closes the least recently used one; the old events it drops move the cursor forward.',
      },
      {
        name: 'HandlerAuth',
        summary: 'How a handler checks a request.',
        members: {
          authorize: 'Checks every request yourself, for example against a session or a signature.',
          token: 'Accepts only `Authorization: Bearer <token>`.',
        },
      },
      {
        name: 'RemoteHandlerOptions',
        summary: 'What the remote handlers need.',
        members: {
          authorize: 'Checks every request yourself, for example against a session or a signature.',
          token: 'Accepts only `Authorization: Bearer <token>`.',
          hub: 'The hub that stores and replays the events.',
          agentFor:
            'The live agent for a stream, or `undefined` when no run owns it. It also needs `status()`, so the enqueue reply reports how many messages wait.',
          heartbeatMs: 'How often to send a keep-alive comment. Defaults to 15 seconds.',
        },
      },
      {
        name: 'RemoteHandlers',
        summary: 'The two fetch handlers, for wiring a router yourself.',
        members: {
          events: 'Receives event batches and serves the live stream.',
          enqueue: 'Posts one message into a live run’s inbox.',
        },
      },
      {
        name: 'eventsHandler',
        summary:
          'A fetch handler that receives event batches and re-exposes them as a Server-Sent Events stream.',
        members: {
          options: 'The hub, the auth and the heartbeat interval.',
        },
      },
      {
        name: 'enqueueHandler',
        summary: 'A fetch handler that posts one message into a live run’s inbox.',
        members: {
          options: 'The hub, the auth and how to find the live agent.',
        },
      },
      {
        name: 'remoteHandler',
        summary: 'One fetch handler for both: `POST/GET <base>/events` and `POST <base>/enqueue`.',
        members: {
          options: 'The hub, the auth, the base path and the heartbeat interval.',
        },
      },
      {
        name: 'RemoteClientOptions',
        summary: 'What `remoteEvents` and `enqueueRemote` need.',
        members: {
          ...authMembers,
          url: 'The URL of the events or enqueue handler.',
          streamId: 'The stream to follow or post into.',
          fetch: 'A fetch implementation. Defaults to the global `fetch`.',
          signal: 'Aborts the stream.',
          after: 'Start after this many events, so a reconnect does not repeat what the page has.',
        },
      },
      {
        name: 'remoteEvents',
        summary:
          'Follow the events of a live run over HTTP. The iterable ends when the stream ends or the signal aborts. Pass it straight to `toUIMessageStream` to draw the run.',
        members: {
          options: 'The URL, the stream and where to resume.',
        },
      },
      {
        name: 'EnqueueResult',
        summary: 'What an enqueue request accepted.',
        members: {
          accepted: 'Whether the run accepted the message.',
          pending: 'How many messages now wait in the inbox.',
        },
      },
      {
        name: 'enqueueRemote',
        summary: 'Post one message into a live run’s inbox. A repeated key keeps one inbox row.',
        members: {
          options: 'The URL, the stream, the text and the idempotency key.',
        },
      },
      {
        name: 'ResumableChatTransport',
        summary:
          'A `DefaultChatTransport` for a route that sends `resumableUIMessageStreamResponse`. It reads each frame’s `id:` as the resume point and sends it back as `Last-Event-ID` on `reconnectToStream`, so `useChat` replays the message that was open. Replay mode stays on, and a consumer’s `prepareReconnectToStreamRequest` still runs.',
        members: {
          resumeFrom:
            'The last resume point the stream reported, or the one the constructor was given for a reload.',
        },
      },
      {
        name: 'ResumableChatTransportOptions',
        summary:
          'What `ResumableChatTransport` accepts: every `HttpChatTransportInitOptions` field, plus a resume point for a reload.',
        members: {
          resumeFrom:
            'The resume point a reload read with `resumePointOf`, so its last message is replaced when the chat resumes.',
        },
      },
    ],
  },
]
