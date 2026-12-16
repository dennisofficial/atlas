# Conversations

One agent serves one thread. Create the agent once, then send messages. A second agent over the
same `store` or `runtime` and `threadId` resumes the thread.

## Lifecycle

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })

const outcome = await agent.send('Hello.')
console.log(outcome.status)
```

- `createAgent` builds the agent without reading the store. The
  thread loads on the first `send`, `resume`, `history` or `lastText`.
- `send` runs a turn when the agent is idle.
- `send` while a turn runs steers that turn at its next step.
- `resume` continues unfinished work or consumes queued input without a new prompt. It returns `paused` if a tool still needs approval.
- `interrupt` stops the running turn with the interrupted outcome.

## Steer a running turn

A second `send` while a turn runs does not start a new turn. The text joins the running turn at its
next step, and both `send` calls resolve with the same outcome.

```ts
const first = agent.send('Plan a trip to Rome.')
const second = agent.send('Make it three days.')
const [a, b] = await Promise.all([first, second])
```

## Pause or stop

Use `await agent.pause()` to keep unfinished work resumable. Use `await agent.stop()` to cancel it and wait for cleanup. To check progress without starting work, call `await agent.status()`. The [lifecycle guide](./durable.md#pause-stop-or-check-a-thread) distinguishes a thread's state from the outcome of a single turn.

## Interrupt

`interrupt` aborts the current turn. The running `send` and any queued steers resolve with the
interrupted outcome. A queued steer does not replay on a later turn.

```ts
agent.interrupt()
```

## Stop the agent from your own rule

Use `maxSteps`, `maxCostUsd`, `timeoutMs` or `stopWhen` for [turn limits](./durable.md#stop-conditions-and-output). To stop on a particular tool result instead, subscribe to the record and call `interrupt()` after the result is committed.

```ts
agent.on('event', (event) => {
  if (event.event.type !== 'tool-result') return
  if (isTooRisky(event.event.modelText)) agent.interrupt()
})

const outcome = await agent.send('Deploy the change.')
console.log(outcome.status, outcome.text)
```

## Turn outcomes

`send` resolves with a `TurnResult`. Read `outcome.status`, an `ETurnStatus` value.

| Status              | Meaning                                 | What to do                        |
| ------------------- | --------------------------------------- | --------------------------------- |
| `completed`         | The turn finished normally.             | Read `lastText()` or `history()`. |
| `idle`              | The turn ended with nothing to do.      | Send a new message.               |
| `interrupted`       | `interrupt()` or a control stopped it.  | Send again when ready.            |
| `failed`            | A model or tool failure ended the turn. | Read `outcome.message` and retry. |
| `paused`            | A tool call waits for an approval.      | Call `respondToApproval`.         |
| `parked`            | A tool call finishes outside the turn.  | Record the result, then resume.   |
| `waiting-for-model` | The turn waits for a model slot.        | Wait for the wake.                |
| `relocation-paused` | The loop yielded at a pause boundary.   | Call `resume()` when ready.       |

A `failed` outcome also carries `cause` and, when known, `failure`.

A `paused` outcome means the turn stopped at a tool call that needs an answer. `callId` names the
call and `reason` says what it waits for. A `parked` outcome means the call handed its work to
something outside the turn, so the turn ends and the result arrives later. Neither status starts a
model call until the call is settled.

`send`, `resume` and `respondToApproval` all return the outcome with these fields:

| Field        | Meaning                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------- |
| `text`       | The final assistant text when the status is `completed`; `undefined` otherwise.           |
| `spend`      | The turn's `TurnCost`, or `undefined` when no step ran. A field is left out when unknown. |
| `output`     | The final reply parsed with your `output` schema, when the status is `completed`.         |
| `stopReason` | A control that stopped the turn: `max-steps`, `max-cost`, `timeout` or `stop-when`.       |

`spend` carries `steps`, `durationMs`, and the tokens (`inputTokens`, `outputTokens`,
`cacheReadTokens`). It also carries `costUsd` when the model declares its price. A token field is
absent when no step reported usage, and `costUsd` is absent when the price is unknown; either way
the field is left out, never set to zero.

An interrupted turn carries no `text` and no `output`, including when `interrupt()` stopped it or a
control such as `maxSteps` did. After an interrupt, `lastText()` returns the last assistant message
stored in the thread, which may be the partial reply the turn left behind.

## Finish an approval on a new worker

The pending call lives in the thread record, not in the process that asked. A worker that opens the
same store or runtime with the same `threadId` finishes it:

```ts
const next = createAgent({ model, runtime, tools, threadId: 'demo' })
const asked = await next.resume()
if (asked.status === 'paused') {
  const approved = await askHuman(asked)
  const result = await next.respondToApproval({ callId: asked.callId, approved })
  console.log(result.status)
}
```

`respondToApproval` records the answer and continues the turn in the same call. If another call needs approval, the result is `paused` again. An answer for a call
that is not awaiting approval rejects with `SdkApprovalError`, and so does a non-boolean `approved`.
A denial records a `tool-denied` result, and the turn carries on without running the tool.

The record holds the answer, so a stored decision wins over the replacement worker's own
`toolApproval` policy: a restart cannot re-ask a call the operator already answered.

For a worker that can die between steps, see [Durable agents](./durable.md).

## Message lanes

`send` places a message in a lane. The lane decides the envelope tag the model sees, so it can tell
your instruction from a notice, another agent, or untrusted data. The text you store stays plain;
the envelope is built when the messages are assembled for the model.

| Lane        | Envelope                        | Use it for                                     |
| ----------- | ------------------------------- | ---------------------------------------------- |
| `user`      | `<operator-said>`               | The person's own message. This is the default. |
| `agent`     | `<agent-said from="…">`         | A message from another agent or session.       |
| `notice`    | `<system-notice kind="…">`      | Something that happened, such as a build.      |
| `untrusted` | `<system-untrusted source="…">` | Text from a stranger, such as a web page.      |

```ts
import { ELane } from '@byatlas/agent-sdk'

await agent.send('What is the price?')
await agent.send({ text: 'Build finished.', lane: ELane.Notice, from: 'ci' })
await agent.send({ text: pageText, lane: ELane.Untrusted, from: pageUrl })
```

`from` is the sender for `agent`, the kind for `notice`, and the source for `untrusted`. A plain
string is the `user` lane.

## Read the thread

`history()` returns the stored record of the thread as `RecordEvent[]`. `lastText()` returns the
text of the last assistant message, or `undefined` when there is none.

```ts
const history = await agent.history()
const text = await agent.lastText()
```

---

Example: [`examples/basic.ts`](../examples/basic.ts) · Store and resume:
[Storage](./storage.md) · Message lanes: [`examples/lanes.ts`](../examples/lanes.ts)
