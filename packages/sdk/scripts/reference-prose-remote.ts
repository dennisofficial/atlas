import type { ReferenceGroupProse } from './reference-prose-types'

const authMembers = {
  token: 'A bearer token, sent as `Authorization: Bearer <token>`.',
  headers: 'Extra headers to send, evaluated per request.',
}

export const remoteGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Remote events',
    intro:
      'Run the agent in one process and draw it in another. `httpEventSink` posts the agent’s events to a URL; `remoteHandler` receives them and serves them back as Server-Sent Events; `remoteEvents` follows that stream in the browser and `enqueueRemote` posts a message into the run’s inbox.',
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
