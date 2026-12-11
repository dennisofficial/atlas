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

## Read the thread

`history()` returns the stored record of the thread as `RecordEvent[]`. `lastText()` returns the
text of the last assistant message, or `undefined` when there is none.

```ts
const history = await agent.history()
const text = await agent.lastText()
```

---

Example: [`examples/basic.ts`](../examples/basic.ts) · Store and resume:
[Storage](./storage.md)
