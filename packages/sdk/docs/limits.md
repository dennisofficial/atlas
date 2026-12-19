# Limits

These are the known limits of the in-process SDK.
- No built-in compaction. Pass `contextRelief` to supply one. See [Advanced](./advanced.md#contextrelief).
- A sub-agent runs in your process on an in-memory store, through `subAgentsPlugin` or a tool you
  write. Its history is gone when the call returns, it cannot ask the parent a question, and it
  does not inherit the parent's tools or prompt. See [Sub-agents](./sub-agents.md).
- No daemon and no control plane. A plugin runs only its pod slot: its tools, hooks, prompts and
  events all work. A member that needs the daemon throws `SdkUnsupportedError`, which names the
  member: `call`, `control.exposePort`, `control.settingsVersions`, `control.memory`, `view` and
  `onDaemonEvent`. The others report the gap their own way: `crew` and `worktrees` throw an `Error`
  that says the pod has none, `sessions.spawn` throws, `messages.send` and `sessions.archive`
  return a `refused` result, and `classifier.status` reports `on: false`.
- One agent serves one thread. `threadId` is fixed at `createAgent`, so there is no way to point a
  running agent at another thread.
- `enqueue` needs a `runtime`. With a store alone it rejects, because there is no durable inbox to
  write to.
- Rewound `tool_search` results are not excluded from tool selection.
- `interrupt()` drops steers that it did not take in. Their `send` resolves with the interrupted
  outcome, and they do not replay on a later turn.
- Tools run in your process unless you pass a `sandbox`. The built-in `local` provider also runs in
  your process; `unprivileged` runs commands as another uid, and the Vercel provider runs them in a
  microVM. `effect` and `pathFields` describe a call: `effect` decides how a missing result is
  recovered and whether calls may run together, and no permission gate reads either one.
- The [instructions](./instructions.md) and [skills](./skills.md)
  plugins use local files, your `WorkspaceFiles` adapter, or the sandbox you pass them. There is no
  managed skill catalogue or Cloud instruction store.
- [Subscriptions](./subscriptions.md) watch from your process. A restart loses the watches. Notices already written to a durable inbox remain available to the worker.
- [MCP](./mcp.md) servers connect from your process. A stdio server is a child that
  stays alive until you close the plugin.
- Send inline bytes for attachments. The in-process SDK cannot fetch files from Atlas Cloud upload IDs or media hashes. See
  [Conversations](./conversations.md#send-an-image-or-a-file).
- A child agent shares no spend and no stream with its parent. See
  [Sub-agents](./sub-agents.md#what-a-child-does-not-share).
- Sandbox state is a row in the thread log. A new process on the same store resumes the sandbox only
  when the provider can reconnect. A provider that cannot throws `SandboxGoneError` and the agent
  starts a new sandbox. The provider owns the workspace; the SDK never copies it in.
- Background shells and live stdin need Atlas Cloud. The SDK's `bash` tool refuses them with a
  reason and runs commands in the foreground.

## Durability and scheduling

- A store is the thread log and nothing more. It has no durable inbox and no writer fencing, so do
  not run two writers on one file. A SQL [durable runtime](./durable.md) adds both.
- No backend schedules work. `enqueue` writes the inbox and returns a receipt; your application
  starts the worker that calls `resume()`.
- One worker owns a thread at a time through the runtime lease. A second worker gets
  `RuntimeBusyError`, and a worker that cannot renew aborts without committing.
- An `idempotencyKey` needs a runtime that supports it: the built-in SQL runtimes do, and a custom
  runtime must set `features.idempotencyKey`. A runtime without the capability rejects
  the key with `RuntimeCapabilityError`. An unkeyed `enqueue` always appends.
- `runtime.discover` is a bounded scan, not a full directory. Each call inspects at most `limit`
  threads with no live lease; a page can hold fewer than `limit` recoverable threads, so page
  through every `next`. It cannot return a thread another worker is still running.
- No backend promises exactly-once external effects. A write can land before a crash and a new
  model call can repeat it, so make the write idempotent in your application. A delivery key stops
  a duplicate inbox row; it does not undo an external write.
