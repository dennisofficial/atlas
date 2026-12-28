# Conversations

One agent serves one thread. Create the agent once, then send messages. A second agent over the
same `store` or `runtime` and `threadId` resumes the thread.

Every snippet here takes a `model`. A test or a first run can pass `scriptedModel` from the
`testing` entry instead, which needs no provider key. See [Test your agent](./testing.md).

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
- `enqueue` writes a message to the durable inbox and starts nothing. It needs a `runtime`; with a
  store alone it rejects. See [Durable agents](./durable.md).

`threadId` is fixed at `createAgent`, so open a second agent to read or continue another thread.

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
interrupted outcome. A queued steer does not replay on a later turn. `interrupt()` returns at once
and does not wait for cleanup; await the turn promise, or call `await agent.stop()` to cancel and
wait in one step.

```ts
const pending = agent.send('Deploy the change.')
agent.interrupt()
const outcome = await pending
```

## Stop the agent from your own rule

Use `maxSteps`, `maxCostUsd`, `timeoutMs` or `stopWhen` for [turn limits](./durable.md#stop-conditions-and-output). To stop on a particular tool result instead, subscribe to the record and call `interrupt()` after the result is committed.

```ts
agent.on('event', (event) => {
  if (event.event.type !== 'tool-result') return
  if (tooRisky(event.event.modelText)) agent.interrupt()
})

const outcome = await agent.send('Deploy the change.')
console.log(outcome.status, outcome.text)
```

`tooRisky` is your own predicate over the tool result text. The listener runs after the result is
committed, so the turn resumes from a recorded result rather than a tool mid-flight.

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
| `output`     | The validated result of the finish call, when the status is `completed`.                  |
| `stopReason` | A control that stopped the turn: `max-steps`, `max-cost`, `timeout` or `stop-when`.       |

`spend` carries `steps`, `durationMs`, and the tokens (`inputTokens`, `outputTokens`,
`cacheReadTokens`). It also carries `costUsd` when the gateway reports its charge or the model
declares its price, with `source` saying which: `ESpendSource.Gateway` or
`ESpendSource.Catalogue`. A token field is
absent when no step reported usage, and `costUsd` is absent when the price is unknown; either way
the field is left out, never set to zero.

`completed` is the only status that yields `text` and `output`. Branch on `status` before you read
them, and keep answering `paused` in a loop, because one turn can stop for approval more than once.

```ts
import { ETurnStatus } from '@byatlas/agent-sdk'

let outcome = await agent.send('Refund order 1042.')
while (outcome.status === ETurnStatus.Paused) {
  const approved = await askHuman(outcome.reason)
  outcome = await agent.respondToApproval({ callId: outcome.callId, approved })
}
if (outcome.status === ETurnStatus.Completed) console.log(outcome.text, outcome.spend?.costUsd)
```

Every branch, including the ones an interactive turn rarely reaches, is in
[`examples/outcomes.ts`](../examples/outcomes.ts).

An interrupted turn carries no `text` and no `output`, including when `interrupt()` stopped it or a
control such as `maxSteps` did. After an interrupt, `lastText()` returns the last assistant message
stored in the thread, which may be the partial reply the turn left behind.

An interrupted outcome also carries `committed`, which is `true` when the turn had already recorded
a tool call or assistant text since the last user message. Use it to tell an interrupt that landed
after real work from one that landed before any.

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

## Restore a chat after a refresh

A reloaded browser tab loses the `useChat` messages. The thread does not. `restoreChat` reads the
stored record and projects it into UI messages, the thread's status, and the call that still waits
for an answer.

```ts
import { restoreChat } from '@byatlas/agent-sdk'

const { status, messages, pendingApproval } = await restoreChat({ agent })
```

Call it on the server with an agent opened over the thread's store or runtime and `threadId`.
`restoreChat` does not run the model. With SQLite or PostgreSQL, it uses `agent.snapshot()` to read the status and history together without writing, so a turn that finishes during refresh cannot leave you with a completed status and an older transcript.

Check that the signed-in account owns the thread before you build that agent. `restoreChat` trusts the agent you give it.

`messages` is an AI SDK `UIMessage[]` that `useChat` and `createAgentUIStreamResponse` accept. Every
id comes from the stored record, so each reload gives the same ids. A tool call is a `dynamic-tool`
part, so a restore needs no tool declarations. Pass your tools once to `createAgent` and
`asAiSdkAgent` for the next turn.

`status` is the value `agent.status()` returns, such as `awaiting-approval` or `completed`.
When the last turn failed, `status.failure` says why: the failure `kind`, its `message` and, when
the provider gave them, the status code and the model id. Show `status.failure.message`, or read
the same detail from the `run-failed` row of `history()`.
`pendingApproval` holds the `callId`, the tool name, the stored input and the reason the call waits.
It is present only while a call waits for an answer, and its `callId` is the `callId` of the
`awaiting-approval` status.

```ts
const { status, pendingApproval } = await restoreChat({ agent })
const waiting = status.status === 'awaiting-approval' ? pendingApproval : undefined
```

Show `waiting.toolName` and `waiting.input` to the reviewer, then answer from the refreshed page the
same way as anywhere else: `agent.respondToApproval({ callId: waiting.callId, approved })`, or an
`approval-responded` tool part that the next `createAgentUIStreamResponse` submits.

A stored answer is never handed back as a fresh decision. A call that was answered shows as settled
rather than `approval-responded`, so the AI SDK helper
`lastAssistantMessageIsCompleteWithApprovalResponses` cannot answer it twice. Only a call that still
waits appears as `approval-requested`.

One step can ask for several approvals at once, for example two reads that may run together. The
record admits one answer at a time, so a restore offers only the call the thread's status names, the
earliest unanswered request. A call that was requested but does not wait yet shows as
`input-available` and keeps its input hidden. Answer the calls in the order they wait. The next call becomes `approval-requested` once you answer the one before it.

If the message has other tool calls, `restoreChat` places the current approval in its own last UI step. This lets `lastAssistantMessageIsCompleteWithApprovalResponses` submit that answer even when a previous result is hidden or another call must wait.

### What reaches the browser

The default projection holds the conversation and keeps internal rows out. Each opt-in adds one
kind of row.

| Content                 | Default                                           | Opt-in                                    |
| ----------------------- | ------------------------------------------------- | ----------------------------------------- |
| Operator messages       | shown                                             | —                                         |
| Other lanes             | hidden                                            | `includeOtherLanes: true`                 |
| Inline images and files | hidden                                            | `includeAttachments: true`                |
| Assistant reasoning     | hidden                                            | `includeReasoning: true`                  |
| Tool call inputs        | hidden, except the input a pending approval needs | `includeToolInputs: true`, or a function  |
| Tool results            | hidden, and a failure shows a generic message     | `includeToolResults: true`, or a function |

A tool call whose result you withhold shows as `input-available`. Pass `includeToolResults: true` to
show every result, or a function to choose per row. The function receives the call id, the tool name,
the output and, when present, `modelText`. It returns the value to show; return `undefined` to
withhold one result.

A tool input stays hidden unless a page needs it. `includeToolInputs: true` shows every input, or a
function that returns the value to show. It receives a `RestoredToolInput`: `callId`, `toolName`
and `input`. Return `undefined` to withhold one input. A UI stream sends a hidden input as
`input: null`, because the AI SDK rejects a tool call without the field; `restoreChat` leaves it
`undefined`. The call a pending approval waits on always
shows its whole input, whatever the function returns.

```ts
await restoreChat({
  agent,
  includeToolInputs: (call) => ({ path: (call.input as { path: string }).path }),
})
```

```ts
await restoreChat({
  agent,
  includeToolResults: (row) => (row.toolName === 'order-status' ? row.output : undefined),
})
```

A tool call that threw shows as `output-error` with a generic message, because the thrown message is
internal by default. `includeToolResults` governs that message as well. With `true` the message is
shown. A function receives it as `error` with `output` undefined, and the string it returns becomes
the `errorText`; any other value keeps the generic message. A withheld result of a call that threw
keeps `output-error` and the generic text: withholding a value does not turn a failure into a call
that is still running.

`RestoreChatOptions` carries the opt-ins, and `RestoredChat` is the result: `status`, `messages` and
`pendingApproval`. Each message carries `metadata` with `interrupted`, `stopped` or `handedOff` when
the reply ended that way. A turn with a typed result has no tool part for the internal
`final_answer` call: its validated input is `metadata.output` on the assistant message. Pass
`messagePer: 'step'` to draw one message per model step instead of per turn, with the ids and the
metadata placement [One message per step](./ui-stream.md#one-message-per-step) describes.

### Tell a lost connection from Stop

An operator stop ends the reply, and a restore records it on the last assistant message as
`interrupted: true` and `stopped: true` together. `interrupt()` and `await agent.stop()` take that
path, and so does any abort the AI SDK adapter forwards, because `asAiSdkAgent` turns an
`abortSignal` into `interrupt()`. The reply keeps the text it had recorded, the same text
`lastText()` returns.

That makes the signal you forward a decision. The [web chat cookbook](./web-chat.md) passes the live
turn's own controller, which only its Stop route aborts, never the request's signal. Forwarding
`request.signal` would abort the turn when a tab closes or a connection drops, so a lost connection
would look like Stop. Keep the turn owned by the server instead: a reload reads `running` with the
committed rows, and the turn finishes on its own.

A restore shows committed rows. It does not replay a stream token by token, so a reply that was still
arriving when the tab closed can fall short of what the model produced. Use [events](./events.md) or
the [AI SDK stream](./ai-sdk.md) for live output.

Do not resubmit the restored transcript as new messages. The thread already holds it, and the
adapter sends only the last user text or approval answer. Send the person's next message instead.

## Message lanes

Use the `ELane` enum to distinguish the user’s instructions from a notice, another agent’s message or external data. The `SendLane` type limits which enum values the SDK accepts.

`send` places a message in a lane. The lane decides the envelope tag the model sees, so it can tell
your instruction from a notice, another agent, or untrusted data. The text you store stays plain;
the envelope is built when the messages are assembled for the model. The SDK tells the model not to wrap its replies in these tags. It does not strip tags from the response, so a requested XML document or code sample stays intact.

| Lane              | Envelope                        | Use it for                                     |
| ----------------- | ------------------------------- | ---------------------------------------------- |
| `ELane.Operator`  | `<operator-said>`               | The person's own message. This is the default. |
| `ELane.Agent`     | `<agent-said from="…">`         | A message from another agent or session.       |
| `ELane.Notice`    | `<system-notice kind="…">`      | Something that happened, such as a build.      |
| `ELane.Untrusted` | `<system-untrusted source="…">` | Text from a stranger, such as a web page.      |

```ts
import { ELane } from '@byatlas/agent-sdk'

await agent.send('What is the price?')
await agent.send({ text: 'Build finished.', lane: ELane.Notice, from: 'ci' })
await agent.send({ text: pageText, lane: ELane.Untrusted, from: pageUrl })
```

`from` is the sender for `agent`, the kind for `notice`, and the source for `untrusted`. A plain
string is the operator lane, and `from` is ignored there. A reserved tag inside the text is escaped
when the envelope is built, so a message cannot close its own envelope.

`ELane.Context` (`<system-context>`) is not a send lane. The SDK builds it from the system prompt
and the plugins' prompt fragments, and `SendLane` rejects it in `send`.

## Send an image or a file

`send` and `enqueue` share the `SendInput` type. Use the object form for attachments. The model must support the file type you send.

The object form of `send` carries more than a lane and `from`. Every field is optional except
`text`.

| Field         | Shape                                             | What happens                                                    |
| ------------- | ------------------------------------------------- | --------------------------------------------------------------- |
| `text`        | `string`                                          | The message body. Required.                                     |
| `requestId`   | `string`                                          | Stored on the `user-said` row so your own reader can find it.   |
| `attachments` | `Attachment[]`                                    | The current shape. A non-empty list wins over the fields below. |
| `images`      | `{ path, mediaType, data, width?, height? }[]`    | Pictures whose bytes travel inline.                             |
| `files`       | `{ path, mediaType, data, filename? }[]`          | Files whose bytes travel inline.                                |
| `uploads`     | `{ uploadId, pathname, name, size, mediaType }[]` | A reference to a stored upload, which the SDK cannot fetch.     |
| `media`       | `{ media, source? }[]`                            | A reference to stored media, which the SDK cannot fetch.        |

`data` is base64 with no `data:` prefix. Use `requestId` to correlate a request with the stored row. The SDK does not deduplicate retries. Check for an existing receipt before posting a second time.

For `attachments`, each entry needs `id`, `name`, `mediaType`, `size` in bytes and `content`. For inline content, pass `{ store: 'inline', data }`. An image can include `image: { width, height }`. If your application already has inline bytes, the `images` and `files` shortcuts build those entries for you. The bytes become part of the thread record. Apply the same retention and access rules to the store as to the original files.

```ts
import { readFile } from 'node:fs/promises'

const picture = 'screen.png'
await agent.send({
  text: 'What does this screen show?',
  requestId: 'ticket-482',
  images: [
    {
      path: picture,
      mediaType: 'image/png',
      data: (await readFile(picture)).toString('base64'),
      width: 1280,
      height: 800,
    },
  ],
})
```

For inline images, stay within 5 MiB and 8,000 pixels on either edge. The provider may have stricter limits. Where Atlas cannot deliver the image (for example, corrupt PNG data), the model may receive a text notice instead. A non-image inline file becomes a file part. The embedded SDK cannot retrieve an upload or media reference from Atlas Cloud. Supply the bytes yourself.

Put `screen.png` and `report.pdf` beside [the complete example](../examples/attachments.ts) and run it from that directory. Check that the reply describes the picture and references a detail found only in the PDF.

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
