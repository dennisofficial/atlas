# Limits

These are the known limits of the in-process SDK.
- Compaction needs the model's context window. The SDK summarizes a long thread by default when the
  model reports one, and never compacts a model whose traits leave it out. See [Compaction](./compaction.md).
- The default compaction estimates tokens from the text it keeps. The estimate is close enough for
  the threshold, not exact. It measures prose in full and shortens only tool results. Each
  compaction is one or more extra model calls on the turn model; their tokens and cost are part of
  `result.spend` and count toward `maxCostUsd`.
- A typed result costs a tool call. The model must call the finish tool, so a provider that forbids
  tool use cannot return `result.output`.
- A model id string always goes through the Vercel AI Gateway. Another provider needs its AI SDK
  package. A gateway model the catalogue does not list runs without a context window, so it is not
  compacted; the gateway still reports the dollars it charged.
- OpenTelemetry spans need an OTel SDK registered in your process. Without one the SDK's GenAI
  spans are no-ops. See [Telemetry](./telemetry.md).
- A sub-agent runs in your process on an in-memory store, through `subAgentsPlugin` or a tool you
  write. It cannot ask the parent a question, and it does not inherit the parent's tools or prompt.
  A `subAgentsPlugin` child keeps running after its spawn call returns and after the parent turn
  ends; it reports its answer as a notice that starts or joins a turn. A mid-turn join is
  in-memory only: with a durable runtime, an ending waits for its group and enters the runtime
  inbox instead. Its history is gone once it reports. A process restart loses every running child
  and its ending, and nothing reports them afterwards: close the plugin, or let the children
  finish, before the process exits. See [Sub-agents](./sub-agents.md).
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
  your process; `unprivileged` runs every command and every file call as another uid through a
  long-lived worker, and the Vercel provider runs them in a microVM. `unprivileged` needs root to
  switch the uid and otherwise throws; pass `isolate: false` to run as the current user. The
  workspace and every directory it writes to must be owned by the sandbox uid, or world-writable;
  the provider does not change ownership. A read root is read only, and a symlink that leaves its
  root is refused. `bash` is not confined to the workspace: it can write anything the uid can reach,
  while the file tools stay inside the workspace and the read roots. `glob` does not throw on an
  escaping pattern; it matches nothing there. The uid worker refuses to overwrite, rename or remove
  a file another user owns, even when the directory is writable, and it does not keep the process
  alive after its work ends. An eve provider runs through its own `start` and `resume`; the SDK
  calls the provider's `prepare` on first start unless you pass the artifact your eve build
  produced. `effect` and `pathFields` describe a call: `effect` decides how a missing result is
  recovered and whether calls may run together, and no permission gate reads either one.
- `modelTimeoutMs` bounds one model call and fails the turn with `SdkModelTimeoutError`, whose
  `spend` covers the model calls before it.
  `toolTimeoutMs` and `toolTimeouts` abort one tool call's signal; a tool that ignores its signal
  still finishes, so they are not a hard deadline. `timeoutMs` remains the whole-turn limit.
- The [instructions](./instructions.md) and [skills](./skills.md)
  plugins use local files, your `WorkspaceFiles` adapter, or the sandbox you pass them. There is no
  managed skill catalogue or Cloud instruction store.
- [Subscriptions](./subscriptions.md) watch from your process. A restart loses the watches. Notices already written to a durable inbox remain available to the worker.
- [Chat SDK threads](./chat.md) map one chat thread to one Atlas thread (`chat:<thread id>`). The bridge keeps one agent per thread and closes the least recently used past `maxAgents` (default 100), so a restart needs a durable `store` or `runtime`. It sends text only: an incoming file is not forwarded to the model. A streamed secret is held back at a partial token, so a value split across deltas does not appear in an intermediate render. An approval is answered only by the person whose message started the paused turn, unless you pass `authorizeApproval`; with `approvals: false` the bridge posts a plain notice instead of buttons. The bridge claims the action ids `atlas-approve` and `atlas-deny`.
- [MCP](./mcp.md) servers connect from your process through `@ai-sdk/mcp`. A stdio server is a
  child that stays alive until you close the plugin. The plugin starts with the legacy handshake
  unless you set `protocolVersionDiscovery`, so a server that requires the modern protocol needs
  that option. A tool result over 30000 characters is cut, and a call that answers with a
  long-running task is refused rather than followed.
- Send inline bytes for attachments. The in-process SDK cannot fetch files from Atlas Cloud upload IDs or media hashes. See
  [Conversations](./conversations.md#send-an-image-or-a-file).
- A turn emits one `turn-end` on every outcome, before `send` settles. A turn that asks again for a
  typed result or takes a joined message still emits one. A `RuntimeBusyError` is admission
  rejection: the turn never started, so it emits no `turn-end`. Any other failure to take the
  thread's lease emits one failed `turn-end`. A listener that throws does not add a second one.
  `result.spend` sums every run of the turn and is absent only when no model call happened. A turn
  error carries the same cost as `error.spend`. See [Turn controls](./controls.md).
- A child agent shares no spend and no stream with its parent. See
  [Sub-agents](./sub-agents.md#what-a-child-does-not-share).
- The UI message stream carries assistant messages. Pass `includeUserMessages` to carry each
  delivered user message on the live stream too, as a `data-user-message` part with the message id,
  so a page can place it and reconcile it with `restoreChat`. `restoreChat` and `uiMessagesOf` always
  return real user messages for stored rows, so a reload needs no marker. Without the option a user
  message on the live stream stays client state. The part's `lane` is always set, and it is
  `ELane.Operator` for the person's own message. See [Draw a run](./ui-stream.md).
- A failed turn ends the UI stream with a `start`, one `error` chunk carrying the failure message
  and a `finish`, so a reader paints the error rather than an empty reply. A typed result draws no
  tool part: the finish call's validated input is the assistant message's `metadata.output`, live
  and restored alike. An array passed to `toUIMessageStream` or `uiMessagesOf` means a stored
  thread; an item that is not a row throws `SdkInputError`. See [Draw a run](./ui-stream.md).
- `createEventHub` holds the buffered events in memory, so its cursor is per process and starts at zero on every start. Each stream keeps the last 1000 events once its readers have them, and the hub keeps 100 streams. Retention never trims past the slowest live reader's cursor, up to `maxRetainedEvents` (4x by default): a reader that falls further behind gets one `stream-error` event and the stream ends for it. A restart loses what no reader had taken, and a `?after=<n>` from a store cursor does not match the hub after a restart: follow the store with `storedTail` when the server may restart or runs serverless. Each sink instance sends a random epoch, so a restarted worker's batches are kept rather than dropped as duplicates. A row the stream already holds under its id, or whose log `seq` is not above the highest it stored, is dropped, so a sink that resends its log in order does not draw it twice even after an old id leaves the bounded window. See [Remote transport](./remote.md).
- A resumable UI stream (`resumableUIMessageStreamResponse`) replays the whole log on every reconnect and resumes at the start of the open AI SDK message, so a reconnect costs one full read of the stream's rows. A resume token is valid only for the same options, SDK version and log: it carries the chunk position, a hash of the projection options and the content hash of the row its message starts after. The helpers take an async iterable of events, not an array of thread rows. The stream draws a waiting user message when its reply starts, carries a failed turn or a `stream-error` as `metadata.error` instead of an `error` chunk (which would stop `useChat`), and it is for the reconnect `GET`, not for a `POST` reply. See [Resume after a reload or a dropped connection](./remote.md#resume-after-a-reload-or-a-dropped-connection).
- Both sinks cut an event at egress, after the policy and the redactor: a string past `maxStringBytes` (64 KiB by default), an array or object past 1000 items or keys, a value deeper than 32 levels, and an event past `maxEventBytes` (256 KiB by default). Payload fields are cut; the event's type, ids, `callId`, `runId`, `threadId` and tool name are kept at every envelope level, including a nested `{ type: 'event', event }` row and a live chunk, and a resend cuts to the same bytes. A cut string ends with a `… [truncated: N bytes]` marker, a cut container gains one marker item or key, and `isTruncated`/`truncationOf` read a cut field, its marker or a cut inside it. A prebuilt tool caps its own output before this cut ever runs: `bash` returns the last 30,000 characters with `output.truncated: true`, `read` at most 2,000 lines, and `grep` 250 matches. A 500 KB bash output therefore arrives already cut by the tool, and `isTruncated` stays `false` for it: the two flags answer two different questions. The defaults keep one event under `MAX_BATCH_BYTES`. A durable row that still does not fit becomes one `stream-error` marker. See [Remote transport](./remote.md#cut-an-event-that-is-too-large).
- `httpEventSink({ policy })` and `durableEventSink({ policy })` apply an `EventPolicy` before the redactor, so raw tool input, tool result, reasoning, user messages and error text never enter a POST body. Every event and stored row is rebuilt from an allowlist of fields that cannot carry tool data or user text, every nested shape has its own projection, so a new payload field or a new nested field stays in the VM rather than leaking by default; an unknown kind is reduced to its `type` and its stamp. `includeAssistantText: false` withholds assistant text, sub-agent prose, an approval reason and an operator-input prompt; `includePaths: false` withholds paths, branch names, instruction-file keys and observed branch heads and repos. With every flag false only names, ids, counts, status, timings and PR links leave. A summary or a withheld field is marked on the event, and every reader draws it as it is. The `redact` function still runs last and covers a retained tool name on both the durable and the live path, besides inputs, outputs, reasons and text. The loop's own stored input is untouched, so the tool still replays. See [Decide what leaves the VM](./remote.md#decide-what-leaves-the-vm).
- The remote transport adds no auth scheme. Pass `token` or `authorize`, and authorize the stream id
  as well as the request.
- A sandboxed loop stores its events through your `append` callback and its inbox through your
  `pending` and `ack` callbacks. The SDK ships no database and starts no timer: you decide when the
  server writes a batch and when the sandbox pulls its inbox. `pullInbox` needs a runtime, because
  the idempotency key that dedups a repeated message lives in the durable inbox. A failed ack leaves
  the message waiting for the next pull, which enqueues the same id again. See
  [Remote transport](./remote.md#loop-in-a-sandbox).
- Redaction is a pattern rule, not a proof. A secret with no recognizable shape and no named value
  gets through. The redactor covers every string field of every event kind at any depth: assistant
  text, reasoning, user text, tool input and output, error and approval text, file paths, branch
  names, remote and preview urls and labels. Fields a plugin adds to an unknown kind are covered
  too. It does not rewrite a file the agent wrote itself. Each stored field is redacted once, when
  it is written. The one deliberate exception is the tool call input: the operational record keeps
  it raw so the loop can run and resume the call, and every read rewrites it. A public listener,
  `history()`, `snapshot()`, the UI stream, the adapter, the remote sink and the chat bridge
  therefore see the redacted value, while the store holds the original. A failed turn's raw cause is
  dropped from what leaves the process. See [Redaction](./redaction.md).
- Spans carry metadata, not content. With `redact` set, a failed call's exception message, stack
  trace and span status message pass through the redactor before export. The AI SDK `telemetry`
  option exports raw prompts and replies, so its `recordInputs` and `recordOutputs` default to
  `false` under `redact`. See [Telemetry](./telemetry.md).
- The [folder loader](./agent-folder.md) reads `instructions.md`, `agent.ts`, `tools/`, `skills/` and
  `connections/`. It does not read eve's other paths: `channels/`, `schedules/`, `hooks/`,
  `subagents/`, `lib/`, `memory.ts` and `sandbox/`. It imports tool modules at load time, so Bun
  needs the files and Node needs `.js` or `.mjs`. It returns `connections/` servers and never
  connects: you own the `mcpPlugin` and its `close()`.
- Sandbox state is a row in the thread log. A new process on the same store resumes the sandbox only
  when the provider can reconnect. A provider that cannot throws `SandboxGoneError` and the agent
  starts a new sandbox. A Vercel sandbox is gone only when `Sandbox.get` reports it missing; any
  other failure is raised and the recorded sandbox is kept. The provider owns the workspace; the SDK
  never copies it in.
- The idle timer counts running operations. A command or file call holds the timer, so a long tool
  cannot have its sandbox stopped underneath it. `close()` is final: a closed session refuses to
  open, and a start that is still in flight is awaited and then stopped.
- Background shells and live stdin need Atlas Cloud. The SDK's `bash` tool refuses them with a
  reason and runs commands in the foreground.
- The test kit replays fixed steps. `t.costUnder` needs a model that reports dollars, so a scripted
  model fails it; assert `t.stepsUnder` or the token counts instead. `t.judge` spends one model call
  per call unless you pass a scripted judge. `runEval` runs one agent in your process and adds no
  discovery, CLI or reporter; your test runner is the reporter. See [Test your agent](./testing.md).
- The headless tool parts draw structure, state and accessibility only. They ship no styles, no
  wording and no approval transport: `onDecision` reports the choice and your application sends it.
  `@byatlas/agent-sdk/tool-view` is pure and runs anywhere; `/tool-view/react` and
  `/tool-view/react-native` need their optional peer, which the core install does not include. See
  [Headless tool calls](./headless.md).

## Durability and scheduling

- A store is the thread log and nothing more. It has no durable inbox and no writer fencing, so do
  not run two writers on one file. A SQL [durable runtime](./durable.md) adds both.
- A stream store's fast paths are optional. `RemoteEventStore` with only `append` and `read` still serves a resumable stream, but every reconnect reads the whole log, which is the cost before snapshots. `putSnapshot`, `snapshotAt`, `latestSnapshot`, `putMessage`, `messages`, `putCoverage` and `coverage` buy the bounded reads in [Long conversations](./remote.md#long-conversations). A store that keeps snapshots must key them by `{ streamId, fingerprint, kind, rowCursor, position }`, or a resume can start at the wrong projection. A store that keeps message entries must also keep the coverage cursor: without it the SDK does not trust the index and reads the whole log, which stays correct but loses the bounded reload.
- `postgresEventStore` stores a whole batch in one statement, whatever its size. `sqlEventStore` on MySQL and SQLite still stores one row per statement, so keep that database close to the receiver.
- A durable sink keeps its acknowledged cursor in the agent runtime's `checkpoint` on the agent's own thread row, so a wiped VM's new log starts again at `0` and resends while a restarted VM sends nothing, and a new stream on the same thread sends only new rows. The row is keyed by the destination, `sinkId` included. A runtime without `checkpoint` falls back to `checkpoint: { read, write }` or to `0`, and `0` is safe because every row id dedups. A row the event policy withheld still advances the cursor.
- A resume token is bound to one projection and one log. It carries a hash of the projection version and options and the content hash of the row its message starts after, so changing the include flags, the SDK version, or the log that holds the snapshot replays the whole log until the page reloads. The hash cannot see a function body, so pass `projectionKey` when your own `redact` or option function changes.
- The memory store and the KV store allocate a cursor per stream with one writer. `memoryEventStore` is for tests, and `kvEventStore` is read-modify-write, so keep one writer per stream. The SQL stores allocate the cursor in their own tables.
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
- The [Workflow SDK adapter](./workflow.md) makes one Atlas turn one Workflow step, not one model
  call. The Atlas record still checkpoints every model step inside that turn, and a re-run turn
  replays the committed ones. The workflow function runs without the Node.js runtime, so the model,
  the tools and the runtime stay inside the `'use step'` factory. An approval hook token names the
  thread and the call; it is not an authorization check. A run that ends does not schedule the next
  one.
- A turn step is retried by its job id, `runId:turnIndex`, through the runtime's job ledger, which
  both SQL runtimes carry. The ledger returns a recorded result instead of running the turn again.
  A process that dies after the thread committed but before the ledger recorded the result leaves
  the step to rebuild its own turn from the thread: status and text survive, the typed `output` and
  the `spend` of that turn do not. A turn with no input of its own records the inbox id it consumed,
  so a retry rebuilds that turn and not a later one. A custom runtime without `jobs` reruns the turn.
- No backend promises exactly-once external effects. A write can land before a crash and a new
  model call can repeat it, so make the write idempotent in your application. A delivery key stops
  a duplicate inbox row; it does not undo an external write.
