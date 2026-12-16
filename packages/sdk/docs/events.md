# Events

The agent emits events while it runs. Subscribe with `on(kind, listener)` for one kind, or read the
whole stream with `events()`.

## on or events()

`AgentEvent` is the union of all live events. `AgentEventOf` selects one member by its `type`. `on` returns an unsubscribe function. Use `AgentEventOf<'turn-end'>` to type a standalone listener.

```ts
const off = agent.on('turn-end', (event) => console.log(event.outcome.status))
try {
  await agent.send('Summarize this thread.')
} finally {
  off()
}
```

`events()` returns an `AsyncIterable<AgentEvent>` that never ends on its own. Break out of the loop when you have what you need.

The iterator starts listening when you start reading, not when you create it. Start the reader before sending. For example, if another part of your app sends messages, use this reader to watch through the next turn:

```ts
for await (const event of agent.events()) {
  if (event.type === 'turn-end') break
}
```

## The event types

| `type`        | Payload                                       | When it fires                                       |
| ------------- | --------------------------------------------- | --------------------------------------------------- |
| `step-start`  | `key`: `{ runId, step, attempt }`             | A model step starts.                                |
| `chunk`       | `key`, `chunk`                                | A stream chunk arrives. See below.                  |
| `step-end`    | `key`, `reason`: `finished` or `aborted`      | A model step ends.                                  |
| `tool-output` | `output`: `{ callId, stream, text }`          | A tool streams a `stdout` or `stderr` chunk.        |
| `retrying`    | `attempt`, `maxAttempts`, `reason`, `delayMs` | A model call fails and retries.                     |
| `event`       | `event` (one core `Event`)                    | A record event is appended to the thread.           |
| `turn-end`    | `outcome` (a `TurnOutcome`)                   | The recorded outcome can precede output validation. |

`tool-output` is a chunk from a running tool, not the tool's result. Only a tool that calls the
`onOutput` it receives in `ToolRun` produces one; an AI SDK tool receives no output channel.

`turn-end` reports the loop outcome. A `completed` event alone does not mean that a structured answer passed validation. Await `send()` for the final result. A rejected call can also fail before any `turn-end` event, so don’t use the iterator alone to detect failure.

| `outcome.status`    | Meaning                                                                            |
| ------------------- | ---------------------------------------------------------------------------------- |
| `completed`         | The model stopped asking for more.                                                 |
| `paused`            | A call waits for approval; carries `callId` and `reason`.                          |
| `parked`            | A call waits for an external result. Use `callId` to match the result to the call. |
| `idle`              | Nothing was left to run.                                                           |
| `interrupted`       | The turn was interrupted; `committed` says whether work landed.                    |
| `relocation-paused` | The turn paused for a handoff to another host.                                     |
| `waiting-for-model` | The model asked the host to wait; carries `waiting`.                               |
| `failed`            | The turn failed; carries `message` and `cause`.                                    |

## Live events versus the record

`step-start`, `step-end`, `chunk`, `tool-output` and `retrying` are live notices. They describe the
turn as it runs and are never stored. A worker that reconnects or resumes sees none of them; it
reads `history()`.

`tool-output` carries `{ callId, stream, text }`. It is not the durable result. The completion you
can read back is the stored `tool-result` record event, delivered by `on('event')`:

```ts
agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log(event.event.name, event.event.modelText)
})
```

## Stream chunks

`chunk` carries a `Chunk`. Read `chunk.type`:

| `chunk.type`       | Fields                    |
| ------------------ | ------------------------- |
| `text-start`       | `id`                      |
| `text-delta`       | `id`, `text`              |
| `text-end`         | `id`                      |
| `reasoning-start`  | `id`                      |
| `reasoning-delta`  | `id`, `text`              |
| `reasoning-end`    | `id`                      |
| `tool-input-start` | `callId`, `name`          |
| `tool-input-delta` | `callId`, `text`          |
| `tool-input-end`   | `callId`                  |
| `tool-call`        | `callId`, `name`, `input` |

Every chunk may also carry `providerMetadata`.

The model's `finish` and `error` chunks never reach `on('chunk')`. They belong to the record: read
the finish reason and the step usage from the stored `assistant-said` event's `finish` and `usage`,
and read a failure from the turn outcome (`on('turn-end')` or the result of `send`). The same holds
for `history()`: the record is the durable view, and the live chunks are only the deltas worth
painting as they arrive.

```ts
agent.on('event', ({ event }) => {
  if (event.type === 'assistant-said')
    console.log(event.finish, event.usage?.inputTokens, event.usage?.outputTokens)
})
```

`finish` is `stop`, `length`, `tool-calls`, `content-filter`, `error` or `other`.

## Record events

`agent.on('event', listener)` receives core events as Atlas appends them. A live event carries `id`, `seq`, `threadId`, `runId`, optional `parentRunId`, `depth` and `at`. When you call `history()`, the SDK builds record events with `epoch` and `prevHash` from the parsed rows.

Common types are `user-said`, `assistant-said`, `tool-called`, `tool-result` and `tool-denied`.
Tool rows also include `tool-dispatched` (execution started), `tool-parked`, `approval-requested`
and `approval-answered`. Other rows record notices, nudges, failures, pods, workspaces and plugin
types.

Custom plugin bodies appended through `ctx.append` appear in `history()` when their schemas are registered. They aren’t emitted through `on('event')` or a new subscription kind like `on('note.saved', …)`. For a live tool result, listen for the core row:

```ts
agent.on('event', (event) => {
  if (event.event.type === 'tool-result') console.log(event.event.name)
})
```

## The approval lifecycle

An approval is a chain of record events on one `callId`:

| Event                | Meaning                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| `tool-called`        | The model asked for the call. Read its input here.                       |
| `approval-requested` | The call waits for an answer. The turn ends with `paused` as its status. |
| `approval-answered`  | An answer arrived: `decision` is `allow` or `deny`.                      |
| `tool-result`        | The call ran after `allow`.                                              |
| `tool-denied`        | The call did not run after `deny`.                                       |

A policy decision made before the call (`approved` or `denied`) dispatches or denies it without an
`approval-requested` row. A replacement worker reuses the saved decision for that call. A new call
can request the same action under a different ID.

## Interrupted results

Read `tool-result` rows with `interrupted: true` before repeating any write. The call was cut short:
the row may hold a partial result, and the tool may have changed external state even though no
result was committed. A `tool-denied` row with `interrupted: true` means the call never ran. An
interrupted `assistant-said` is an unfinished reply. These rows remain in the record even if the
resumed turn later completes, and the resume nudge tells the model a call was cut off.

---

Example: [`examples/streaming.ts`](../examples/streaming.ts) ·
[`examples/tool-progress.ts`](../examples/tool-progress.ts)
