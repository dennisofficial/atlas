# Conversations

One agent serves one thread. Create the agent once, then send messages. A second agent over the
same `store` and `threadId` resumes the thread.

## Lifecycle

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })

const outcome = await agent.send('Hello.')
console.log(outcome.status)
```

- `createAgent` builds the agent and loads the thread from the store.
- `send` runs a turn when the agent is idle.
- `send` while a turn runs steers that turn at its next step.
- `interrupt` stops the running turn with the interrupted outcome.

## Steer a running turn

A second `send` while a turn runs does not start a new turn. The text joins the running turn at its
next step, and both `send` calls resolve with the same outcome.

```ts
const first = agent.send('Plan a trip to Rome.')
const second = agent.send('Make it three days.')
const [a, b] = await Promise.all([first, second])
```

## Interrupt

`interrupt` aborts the current turn. The running `send` and any queued steers resolve with the
interrupted outcome. A queued steer does not replay on a later turn.

```ts
agent.interrupt()
```

## Stop the agent from your own rule

You can watch the record and stop the turn when your own condition holds. Filter for the stored
`tool-result` event, check the result, then call `interrupt()`. Tools already dispatched finish and
commit their result, so the turn ends `interrupted` with `committed: true` and no further model step
starts.

```ts
agent.on('event', (event) => {
  if (event.event.type !== 'tool-result') return
  if (isTooRisky(event.event.modelText)) agent.interrupt()
})

const outcome = await agent.send('Deploy the change.')
console.log(outcome.status, outcome.text)
```

## Turn outcomes

`send` resolves with a `TurnOutcome`. Read `outcome.status`, an `ETurnStatus` value.

| Status              | Meaning                                 | What to do                        |
| ------------------- | --------------------------------------- | --------------------------------- |
| `completed`         | The turn finished normally.             | Read `lastText()` or `history()`. |
| `idle`              | The turn ended with nothing to do.      | Send a new message.               |
| `interrupted`       | `interrupt()` stopped the turn.         | Send again when ready.            |
| `failed`            | A model or tool failure ended the turn. | Read `outcome.message` and retry. |
| `paused`            | The turn waits on a parked tool call.   | Resolve the call, then resume.    |
| `parked`            | A tool call is parked at a boundary.    | Resolve the call, then resume.    |
| `waiting-for-model` | The turn waits for a model slot.        | Wait for the wake.                |
| `relocation-paused` | The session moved to another host.      | Wait for the host to resume.      |

A `failed` outcome also carries `cause` and, when known, `failure`.

`send` resolves with the `TurnOutcome` plus `text` and `spend`.

| Field   | Meaning                                                                                   |
| ------- | ----------------------------------------------------------------------------------------- |
| `text`  | The final assistant text when the status is `completed`; `undefined` otherwise.           |
| `spend` | The turn's `TurnCost`, or `undefined` when no step ran. A field is left out when unknown. |

`spend` carries `steps`, `durationMs`, and the tokens (`inputTokens`, `outputTokens`,
`cacheReadTokens`). It also carries `costUsd` when the model declares its price. A token field is
absent when no step reported usage, and `costUsd` is absent when the price is unknown; either way
the field is left out, never set to zero.

After an interrupt, read `outcome.text` for that turn's partial result; `lastText()` still returns
the last assistant message stored in the thread.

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
