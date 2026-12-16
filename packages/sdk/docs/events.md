# Events

The agent emits events while it runs. Subscribe with `on(kind, listener)` for one kind, or read the
whole stream with `events()`.

## on or events()

`on` returns an unsubscribe function. The listener receives the narrow type for its `kind`.

```ts
const off = agent.on('turn-end', (event) => console.log(event.outcome.status))
off()
```

`events()` returns an `AsyncIterable<AgentEvent>` that never ends on its own. Break out of the loop
when you have what you need.

```ts
for await (const event of agent.events()) {
  if (event.type === 'turn-end') break
}
```

## The event types

| `type`        | Payload                                       | When it fires                             |
| ------------- | --------------------------------------------- | ----------------------------------------- |
| `step-start`  | `key` (run, step, attempt)                    | A model step starts.                      |
| `chunk`       | `key`, `chunk`                                | A stream chunk arrives. See below.        |
| `step-end`    | `key`, `reason`                               | A model step ends.                        |
| `tool-output` | `output` (a tool output notice)               | A tool call settles.                      |
| `retrying`    | `attempt`, `maxAttempts`, `reason`, `delayMs` | A model call fails and retries.           |
| `event`       | `event` (one core `Event`)                    | A record event is appended to the thread. |
| `turn-end`    | `outcome` (a `TurnOutcome`)                   | The turn ends. Fires once per turn.       |

## Live events versus the record

`step-start`, `step-end`, `chunk`, `tool-output` and `retrying` are live notices. They describe the
turn as it runs and are never stored. A worker that reconnects or resumes sees none of them; it
reads `history()`.

`tool-output` is a streamed notice that a tool call settled; it is not the durable result. The
completion you can read back is the stored `tool-result` record event, delivered by `on('event')`:

```ts
agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log(event.event.name, event.event.modelText)
})
```

## Stream chunks

`chunk` carries a `Chunk`. Read `chunk.type`:

| `chunk.type`       | Text field      |
| ------------------ | --------------- |
| `text-start`       | —               |
| `text-delta`       | `chunk.text`    |
| `text-end`         | —               |
| `reasoning-start`  | —               |
| `reasoning-delta`  | `chunk.text`    |
| `reasoning-end`    | —               |
| `tool-input-start` | —               |
| `tool-input-delta` | `chunk.text`    |
| `tool-input-end`   | —               |
| `tool-call`        | —               |
| `finish`           | —               |
| `error`            | `chunk.message` |

## Record events

The `event` kind wraps one core `Event` as the SDK appends it, so `on('event')` is the live view of
the same rows that `history()` reads later. Common types are `user-said`, `assistant-said`,
`tool-called`, `tool-result` and `tool-denied`.

```ts
agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log(event.event.name)
})
```

## The approval lifecycle

An approval is a chain of record events on one `callId`:

| Event                | Meaning                                               |
| -------------------- | ----------------------------------------------------- |
| `tool-called`        | The model asked for the call. Read its input here.    |
| `approval-requested` | The call waits for an answer. The turn ends `paused`. |
| `approval-answered`  | An answer arrived: `allow` or `deny`.                 |
| `tool-result`        | The call ran after `allow`.                           |
| `tool-denied`        | The call did not run after `deny`.                    |

A replacement worker reuses the saved decision for that call. A new call can request the same action under a different ID.

## Interrupted results

Read `tool-result` rows with `interrupted: true` before repeating any write. The tool may have changed external state even though no result was saved. A `tool-denied` row with `interrupted: true` means the call stopped before execution. An interrupted `assistant-said` is an unfinished reply. These rows remain in the record even if the resumed turn later completes.

---

Example: [`examples/streaming.ts`](../examples/streaming.ts)
