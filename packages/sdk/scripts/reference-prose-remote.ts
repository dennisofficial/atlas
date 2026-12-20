import type { ReferenceGroupProse } from './reference-prose-types'

const authMembers = {
  token: 'A bearer token, sent as `Authorization: Bearer <token>`.',
  headers: 'Extra headers to send, evaluated per request.',
}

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
          type: 'The event kind.',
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
          'What an append callback stored: `stored` for a new batch, `duplicate` for one it already has, or an object that also names the cursor of the last stored event.',
      },
      {
        name: 'EventBatchHandlerOptions',
        summary: 'What `eventBatchHandler` needs: the auth and the append callback.',
        members: {
          ...authMembers,
          append:
            'Write one batch. Key the rows on `(streamId, epoch, seq)` so a retried batch answers `duplicate`. Return the cursor the store assigned when a reader needs to resume.',
        },
      },
      {
        name: 'eventBatchHandler',
        summary:
          'A fetch handler that stores event batches in your database, for a sandbox that owns the loop. It validates and size-limits a batch like `eventsHandler`, and answers `{ stored }`: `true` for a new batch, `false` for a duplicate, with the cursor when `append` returns one.',
        members: {
          options: 'The auth and the append callback.',
        },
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
          live: 'A function from the last stored cursor to events that arrive after it, such as `(after) => remoteEvents({ url, streamId, after })`. An entry at or below the cursor is dropped.',
        },
      },
      {
        name: 'eventSource',
        summary:
          'Project stored events, then an optional live tail. Pass it to `toUIMessageStream` or `uiMessagesOf` to draw a sandboxed run that has several turns in its log.',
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
            'Stores one batch. A batch whose number is not newer under its epoch is a duplicate.',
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
          agentFor: 'The live agent for a stream, or `undefined` when no run owns it.',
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
    ],
  },
]

export const eventPolicyGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Event policy',
    intro:
      'An event policy decides what leaves the process. Apply it at the sink, so the loop keeps its raw tool input for replay, and the stored or posted rows carry only the safe values a reader needs. A transformed event carries a `policy` mark, and every reader draws it unchanged.',
    entries: [
      {
        name: 'EventPolicy',
        summary:
          'What may leave the process: tool inputs, tool results, reasoning, user messages and error text. An unset field uses the same default as the matching reader option, except `includeErrorText`, which defaults to `true`.',
        members: {
          includeToolInputs:
            'Keep every tool input, or return the value to show for one call. Default `false`, so the input is removed and marked withheld.',
          includeToolResults:
            'Keep every result and error, or return the value to show for one result. Default `false`, so the output is removed and the error is neutralised.',
          includeReasoning: 'Keep the assistant’s reasoning parts and deltas. Default `false`.',
          includeUserMessages:
            'Keep `user-said` rows. A function keeps a message when it returns a part and drops it when it returns `undefined`. Default `false`.',
          includeErrorText:
            'Keep error and failure messages: a tool error, an `error` chunk and a failed `turn-end`. Default `true`. When `false`, each becomes a fixed neutral string so the failure status still renders.',
        },
      },
      {
        name: 'EventPolicyField',
        summary:
          'How the policy left one field: `summary` for a safe replacement the event still carries, or `withheld` for a field it removed.',
      },
      {
        name: 'EventPolicyMark',
        summary:
          'The `policy` field a transformed event carries, so a reader skips its own function and draws the value as it is.',
        members: {
          input: 'How the tool input was left, when it was touched.',
          result: 'How the tool result and error text were left, when they were touched.',
        },
      },
      {
        name: 'eventPolicyMarkOf',
        summary:
          'Reads the `policy` mark of a row or a live event, or `undefined` when the event is raw.',
        members: {
          item: 'A stored row or a live event to inspect.',
        },
      },
      {
        name: 'WITHHELD_ERROR_TEXT',
        summary:
          'The neutral text that replaces a tool error, an error chunk and a failed turn message when `includeErrorText` is `false`.',
      },
      {
        name: 'applyEventPolicy',
        summary:
          'Build the egress transform for a policy: one function from a live event to zero or more events, plus `flush`. It holds nothing back, so `flush` returns an empty array.',
        members: {
          policy: 'The fields that may leave the process.',
        },
      },
      {
        name: 'applyEventPolicyToEvents',
        summary: 'Apply a policy to an array of recorded live events, as one egress would.',
        members: {
          args: 'The events to convert, in order, and the fields that may leave the process.',
        },
      },
      {
        name: 'applyEventPolicyToRows',
        summary:
          'Apply a policy to `agent.history()` rows, so a stored replay carries the same safe values without touching the loop’s own stored input.',
        members: {
          args: 'The stored thread rows to convert, in order, and the fields that may leave the process.',
        },
      },
    ],
  },
]
