import type { ReferenceGroupProse } from './reference-prose-types'

const authMembers = {
  token: 'A bearer token, sent as `Authorization: Bearer <token>`.',
  headers: 'Extra headers to send, evaluated per request.',
}

export const durableSinkGroups: readonly ReferenceGroupProse[] = [
  {
    title: 'Durable remote events',
    intro:
      'A loop that runs in a VM must not lose a stored row to a crash or an outage. `batchRowsOf` gives each row of a batch the stable id a store keys it on, and `durableEventSink` reads the agent’s own log after a cursor and resends it until the server accepts every row.',
    entries: [
      {
        name: 'BatchRow',
        summary: 'One event of a batch, with the id a store keys it on.',
        members: {
          id: 'The row’s stable id: its own when it came from the agent’s log, else the batch position.',
          event: 'The event itself.',
        },
      },
      {
        name: 'batchRowsOf',
        summary:
          'Expand a batch into rows with a stable id, also through an older `{ type: "event", event: row }` envelope. Key each stored row on `(streamId, id)`: a sink that sends its durable log again after a restart carries the same ids, so nothing is stored twice.',
        members: {
          batch: 'The batch the handler received.',
        },
      },
      {
        name: 'storedRowsOf',
        summary:
          'The stored rows of a batch, which is what a page draws. A `{ type: "event", event }` envelope is unwrapped, and a live chunk, step marker, tool output, turn end or stream error is dropped, so each row\'s payload is at the top level.',
        members: {
          batch: 'The batch the handler received.',
        },
      },
      {
        name: 'DurableEventSinkOptions',
        summary: 'What `durableEventSink` accepts.',
        members: {
          ...authMembers,
          url: 'The absolute URL that receives the batches.',
          streamId: 'One live stream: a thread id or a run id.',
          sinkId:
            'A stable name for the receiver when the checkpoint must survive a URL change. The default checkpoint key is the URL.',
          agent:
            'The agent whose durable log is the record. Its `history()` rows are what the server keeps, and its `threadId`, when it has one, names the runtime row that keeps the acknowledged cursor.',
          startCursor:
            'The `seq` the sink starts after. Defaults to the checkpoint, then `0`; `0` resends the whole log and the row ids dedup it.',
          checkpoint:
            'Keep the acknowledged cursor yourself instead of in the agent runtime’s `checkpoint`. It is written only after the server accepts a batch.',
          policy:
            'Withhold, summarise or keep each sensitive field. It applies to a resent row too.',
          redact:
            'Rewrite each row before it is queued. It also covers a retained tool name on the durable and the live path.',
          fetch: 'A fetch implementation. Defaults to the global `fetch`.',
          batchSize:
            'Rows per POST. Defaults to 200. A batch is also split by bytes so the receiver accepts it.',
          maxBufferBytes:
            'How many bytes of live tail to hold before dropping it. Defaults to 256 KiB.',
          intervalMs:
            'How often to read the log on its own. `0` reads it only on `push`, `flush` and `close`. Defaults to 250 ms.',
          retryDelayMs: 'The first retry delay; it doubles each attempt. Defaults to 250 ms.',
          maxRetryDelayMs: 'The longest retry delay. Defaults to 15 seconds.',
          closeTimeoutMs: 'How long `close()` keeps retrying by default. Defaults to 5 seconds.',
          maxStringBytes: 'Cut a string past this many escaped JSON bytes. Defaults to 64 KiB.',
          maxEventBytes: 'Cut an event past this many serialized bytes. Defaults to 256 KiB.',
          setTimer: 'A timer implementation, for tests.',
          clearTimer: 'The matching clear function, for tests.',
          wait: 'Replace the backoff sleep, so a test runs without waiting.',
        },
      },
      {
        name: 'durableEventSink',
        summary:
          'Post the agent’s durable log to one URL. It starts reading the log on creation and polls it while open, so a restarted VM sends its backlog without a new event. A row is resent after a crash or an outage until the server answers `stored` or `duplicate`, and the reason it can be resent is the row id: the server drops a row it already has. A durable row waits until the live text queued before it has been sent, and an oversized row becomes one stable notice. Live chunks ride along as a best-effort tail; the log is the record.',
        members: {
          options: 'The URL, the stream, the agent and the retry limits.',
        },
      },
      {
        name: 'DurableLogRow',
        summary: 'One row of the agent’s durable log: what a sink needs to read and send it.',
        members: {
          type: 'The row kind.',
          seq: 'The row’s position in the thread. The sink’s cursor is the last one the server accepted.',
          id: 'The row id, which the server dedups a resend on.',
        },
      },
      {
        name: 'DurableSinkStats',
        summary: 'What a durable sink has sent, failed, dropped and still holds.',
        members: {
          batches: 'Batches the receiver accepted.',
          events: 'Events the receiver accepted.',
          failed: 'Attempts that failed and are being retried.',
          dropped:
            'Live events dropped because the buffer was full, or a stored event too large for one body. An oversized row leaves one `stream-error` marker with a stable id and that row’s log seq.',
          cursor: 'The `seq` of the last durable row the server accepted and the checkpoint holds.',
          pending: 'Durable rows the log holds after the cursor, which the sink has not sent yet.',
        },
      },
      {
        name: 'DurableEventSink',
        summary:
          'A sink that sends the agent’s durable log: it resends every row after a crash or an outage, and the server dedups on the row id.',
        members: {
          push: 'Hand it an agent event. A stamped log row only wakes the pump, because the log sends that row. The rest is a best-effort tail.',
          flush:
            'Sends the log and the queued tail now, then writes the checkpoint. It rejects when that write cannot be saved; the cursor stays pending and the next poll retries it.',
          close:
            'Sends the tail, retries the pending checkpoint until `timeoutMs`, then stops retrying. It rejects when the checkpoint is still unsaved. What is still unsent is in `stats()`.',
          stats: 'Reads the counters, the cursor and the unsent rows.',
        },
      },
    ],
  },
]
