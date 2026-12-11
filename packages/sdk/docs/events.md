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

## Tool output versus a tool result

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

The `event` kind wraps one core `Event` as the SDK appends it. Common types are `user-said`,
`assistant-said`, `tool-called` and `tool-result`. Use it to observe the durable record, and
`history()` to read it later.

```ts
agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log(event.event.name)
})
```

---

Example: [`examples/streaming.ts`](../examples/streaming.ts)
