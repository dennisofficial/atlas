# Troubleshooting

A turn can **resolve with a status** or **reject with an error**. Handle both. A `failed` turn is a result, not an exception. A rejected call can still leave a message, tool result or model reply in the thread. Check the record before retrying a write.

## Start with the last turn

```ts
import { RuntimeBusyError, SdkOutputError, type Agent } from '@byatlas/agent-sdk'

async function ask(agent: Agent) {
  try {
    const result = await agent.send('Review the latest build.')
    if (result.status === 'failed') {
      console.error(result.runId, result.failure?.kind, result.message)
      return
    }
    console.log(result.runId, result.status, result.stopReason)
  } catch (error) {
    if (error instanceof RuntimeBusyError) {
      console.log('Another worker owns this thread.')
      return
    }
    if (error instanceof SdkOutputError) {
      console.log('The final answer failed validation.', error.issues.length)
      return
    }
    throw error
  }
}
```

Use a private log for diagnostics. Provider errors, tool arguments and validation issues can contain user data. To find out what happened without running another model call, inspect the same thread:

```ts
const state = await agent.status()
console.log(state.status, state.pendingInputs, state.callId, state.stopReason)
const events = await agent.history()
console.log(events.slice(-5).map(({ seq, type }) => ({ seq, type })))
```

`status()` describes the thread **now**. `result.status` describes the turn that returned. A new input, a different worker or a pending approval can make them differ. See [turn outcomes](./conversations.md#turn-outcomes) and [thread states](./durable.md#check-from-a-different-process).

## The agent did not answer

| Symptom                                           | Check                                                                                                                        | Next step                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The first call fails                              | Check provider credentials, model ID and endpoint. For OpenAI-compatible servers, use the base URL, not the full chat route. | Run [one plain text request](./getting-started.md) before adding tools. Inspect `result.cause` on a failed turn.                          |
| `resume()` returns `idle`                         | No unfinished work or queued input remains.                                                                                  | Read `lastText()` or `history()` for the previous answer. Use `send()` for a new question.                                                |
| `enqueue()` returned an ID but nothing ran        | The ID is a receipt, not a result.                                                                                           | Notify a worker to call `resume()` on the [same database and thread](./durable.md).                                                       |
| A second `send()` didn’t produce a separate reply | The first turn was still active.                                                                                             | Concurrent sends can [steer the active turn](./conversations.md#steer-a-running-turn). Await the first call before starting another turn. |
| No `text` or `output`                             | Look at the status and stop reason. A tool proposal isn’t a final answer.                                                    | Answer the pending call or address the limit. Don’t treat `lastText()` as proof the latest turn completed.                                |
| The stream never closes                           | `agent.events()` is a subscription, not a promise for a single turn.                                                         | Subscribe before sending, exit on `turn-end` and handle rejected calls separately. See [Events](./events.md).                             |
| History disappeared                               | Compare the backend, absolute database path, `threadId` and registered plugin schemas.                                       | Reopen the original store. A new default in-memory agent starts empty.                                                                    |
| A browser shows a reply twice                     | Both the live stream and the final text were appended.                                                                       | Render `useChat` messages directly or collect the stream once. See [Vercel AI SDK](./ai-sdk.md).                                          |

## The SDK rejected a call

| Error                      | What to do                                                                                                                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RangeError`               | Check the [turn limits](./controls.md#bound-a-turn) and `leaseMs`. Pass milliseconds, not seconds.                                                                                                                      |
| `SdkOutputError`           | Inspect `issues` and the final `text` privately. Fix the schema or prompt. No automatic repair call is made.                                                                                                            |
| `SdkCostUnknownError`      | `spentUsd` covers only the priced work. Use a priced model port or a step limit.                                                                                                                                        |
| `SdkApprovalError`         | Reload the pending `callId`. Answer once with a boolean, on the right thread. Don’t repeat an answer another worker already recorded.                                                                                   |
| `RuntimeBusyError`         | A worker holds the lease. Let it finish, or wait for expiry after a crash. Don’t start a replacement on a different thread.                                                                                             |
| `RuntimeLeaseLostError`    | Stop writing through the old lease. Check for another owner, a blocked event loop or a database delay. Before [recovery](./durable.md#what-happens-to-unfinished-tools), check which external writes already succeeded. |
| `SdkUnsupportedError`      | Read `member`. Check for an unavailable [host service](./plugins.md#full-plugins) or an unsupported [adapter input](./ai-sdk.md#what-goes-into-the-thread).                                                             |
| `SdkEventNotDeclaredError` | Check the event’s `type` against the plugin’s registered event schemas. Register the same plugin on the next worker.                                                                                                    |
| `PathOutsideRootError`     | A file operation resolved outside the configured `root`. Pass a path under the intended directory. Import this error from `@byatlas/agent-sdk/tools`.                                                                   |

Other errors, including a rejected model factory or a database driver error, can propagate unchanged. Preserve the original cause. Don’t automatically retry every exception.

## A tool didn’t run or appeared to run twice

Read `tool-called`, `approval-requested`, `approval-answered`, `tool-denied` and `tool-result` in sequence. Match rows by `callId`, not by tool name. A tool exception can become a failed tool result that the model handles, even if the **turn** completes. Look at the recorded result before assuming the tool succeeded.
- **No call:** check that the model supports tools, the name is available and the description explains when to use it. A [deferred tool](./tools.md) must first be selected with `tool_search`.
- **Waiting:** `resume()` alone won’t approve a call. Use [respondToApproval](./controls.md#decide-which-tools-can-run) or the adapter’s approval response, not both.
- **No receipt after a crash:** a missing result doesn’t prove a write failed. Check the destination first. Reuse a stable business key across attempts. A new tool call can have a different call ID.

## Check the installed version

Read `node_modules/@byatlas/agent-sdk/docs/reference.md` for the root signatures your application actually installed, and the matching `reference-*.md` page for a subpath. Both entry points are ESM. Import the prebuilt tools from `@byatlas/agent-sdk/tools`, not from the root. Run SQLite on Bun or Node.js 22.13 or later. If you bundle a server application, keep the native SQLite driver available to the runtime, as in the [Next.js example](./web-chat.md#1-set-up-the-app-router).
