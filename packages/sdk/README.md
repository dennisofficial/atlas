# @dltech/atlas-sdk

Install [`@byatlas/agent-sdk`](https://www.npmjs.com/package/@byatlas/agent-sdk) to run Atlas's agent loop in your own process. The workspace name is `@dltech/atlas-sdk`. You supply the model and tools. No Atlas control plane, pod or daemon is required.

Use Bun or Node 22+ with AI SDK 7. The SQLite runtime and the SQLite event store need Bun or Node 22.13+. For PostgreSQL, pass a `pg.Pool` from your application.

[Start here](https://docs.byatlas.io/sdk/getting-started) | [Run a durable worker](https://docs.byatlas.io/sdk/durable) | [All guides](https://docs.byatlas.io/sdk) | [Reference](https://docs.byatlas.io/sdk/reference)

## Owns

- `createAgent`, the facade for the in-process agent.
- The event stream over `on` and an async iterator.
- The history stores (`inMemoryStore`, `fileStore`) and fenced runtimes (`sqliteRuntime`, `postgresRuntime`).
- Typed results, execution limits, tool approvals, default compaction and the `asAiSdkAgent` adapter.
- Typed tool parts for a live stream and a stored row: `isToolPart`, `isToolEvent`, `isToolFailure`, `toolEventOf`, `toolTitleOf`, `toolGroupSummaryOf` and `parseUnifiedDiff`.
- A tool-call view model with a typed target, measure and detail for any renderer: `toolViewOf`, `toolSegmentsOf` and `toolSummaryOf` on `@byatlas/agent-sdk/tool-view`.
- Unstyled tool-call parts for React and React Native. They own the open state, the approvals and the accessibility.
- UI message chunks from live, stored or remote events: `toUIMessageStream`. It can add user-message markers and a chosen tool-input summary. `messagePer: 'step'` gives one message per model step for a long turn. On a live stream, a failed turn gives one `error` chunk and then `finish`.
- Resumable UI streams: `resumableUIMessageStream`, `resumePointOf` and `ResumableChatTransport`. An opaque message token replays the open message after a dropped connection or a reload.
- A stream store port with memory, SQL, KV, SQLite and Postgres adapters on `@byatlas/agent-sdk/store`. The adapters keep snapshots, so a long conversation resumes without a read of the whole log.
- The readers of that store on `@byatlas/agent-sdk/remote`: `resumableRoute`, `resumePointOfStore` and `messagesBefore`.
- UI messages from the same stored events: `uiMessagesOf`, at parity with `restoreChat`.
- Secret redaction before the UI and the wire. The loop keeps its raw tool input.
- An event policy that rebuilds every event and stored row from an allowlist before a sink posts it. Tool input, results, reasoning, user messages, error text, assistant text and paths stay in the VM when their flags are off.
- An HTTP event transport on `@byatlas/agent-sdk/remote`, with a sink that resends the agent's durable log, so a crash or an outage loses no row. With a SQL runtime, the acknowledged cursor stays on the agent's thread row, and a new stream to the same destination sends only new rows.
- Event truncation at egress. `isTruncated` and `truncationOf` read each cut field.
- A live tail that reads the consumer's own store after a cursor, so a server restart does not stop the page.
- Durable storage and inbox handlers for a loop that runs in a sandbox.
- A Chat SDK bridge on `@byatlas/agent-sdk/chat`.
- A folder loader on `@byatlas/agent-sdk/folder`: `instructions.md`, `agent.ts`, `tools/`, `skills/` and `connections/`, as Vercel eve lays them out.
- Opt-in coding, instructions, skills, delegation, web, MCP and subscription plugins for applications without a daemon.
- Optional sandbox providers (`local`, `unprivileged`, Vercel Sandbox, an eve adapter) that `bashTool`, `fileTools` and the workspace plugins run through, on the same `FileSystemPort`/`ProcessPort` as Atlas Cloud. `unprivileged` runs commands and file calls as its uid, and `readRoots` lets the agent read grants it cannot write.
- A test kit on `@byatlas/agent-sdk/testing`: a scripted model, `defineEval` with assertions and a judge, and an event collector, so tests and evals run without a model key.
- The npm build of the published bundle.

## Does not own

- The loop itself, its retries, dispatch and outcomes: `@dltech/atlas-agent`.
- The model adapters: `@dltech/atlas-model-runtime`.
- The plugin contract and slot composition: `@dltech/atlas-plugin-sdk`.
- The pod's daemon-backed implementations of the tool ports: they stay in Atlas Cloud. The SDK runs
  the same tools from `@dltech/atlas-tools` over its own sandbox providers.

## Entry points

| Import                                      | Use it for                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `@byatlas/agent-sdk`                        | `createAgent`, stores, events, plugins and the types.                                                   |
| `@byatlas/agent-sdk/tools`                  | `fileTools`, `bashTool` and `PathOutsideRootError`.                                                     |
| `@byatlas/agent-sdk/sandbox`                | Sandbox interface, `local`, `unprivileged`, `sandboxTools` and `sandboxFiles`.                          |
| `@byatlas/agent-sdk/sandbox/vercel`         | `vercelSandbox` on the optional `@vercel/sandbox` peer.                                                 |
| `@byatlas/agent-sdk/sandbox/eve`            | `fromEveSandbox`, with eve as an optional peer.                                                         |
| `@byatlas/agent-sdk/workflow`               | Run a thread on the Workflow SDK, one turn per step.                                                    |
| `@byatlas/agent-sdk/remote`                 | The HTTP event sinks, their handlers, and the clients that read events and pull an inbox.               |
| `@byatlas/agent-sdk/tool-parts`             | Draw tool calls in a client component: the guards, titles, diffs and truncation readers.                |
| `@byatlas/agent-sdk/tool-view`              | The shared tool-call view model, segments, summaries and formatters.                                    |
| `@byatlas/agent-sdk/tool-view/react`        | Headless tool-call parts and `useToolCalls` for React on the web.                                       |
| `@byatlas/agent-sdk/tool-view/react-native` | The same parts on `View`, `Text` and `Pressable` for React Native.                                      |
| `@byatlas/agent-sdk/folder`                 | Load an agent from `instructions.md`, `agent.ts`, `tools/` and `skills/`.                               |
| `@byatlas/agent-sdk/chat`                   | Answer Slack, Teams, Discord and other Chat SDK threads.                                                |
| `@byatlas/agent-sdk/testing`                | A scripted model, evals and an event collector.                                                         |
| `@byatlas/agent-sdk/store`                  | `RemoteEventStore`, `memoryEventStore`, `sqlEventStore`, `kvEventStore` and the `eventStoreSchema` DDL. |
| `@byatlas/agent-sdk/store/sqlite`           | `sqliteEventStore` on `bun:sqlite` or `node:sqlite`.                                                    |
| `@byatlas/agent-sdk/store/postgres`         | `postgresEventStore` on a Postgres pool.                                                                |

The workspace names start with `@dltech/atlas-sdk`: `@dltech/atlas-sdk/tools`, `@dltech/atlas-sdk/sandbox`, `@dltech/atlas-sdk/sandbox/vercel`, `@dltech/atlas-sdk/sandbox/eve`, `@dltech/atlas-sdk/workflow`, `@dltech/atlas-sdk/remote`, `@dltech/atlas-sdk/tool-parts`, `@dltech/atlas-sdk/tool-view`, `@dltech/atlas-sdk/tool-view/react`, `@dltech/atlas-sdk/tool-view/react-native`, `@dltech/atlas-sdk/folder`, `@dltech/atlas-sdk/chat`, `@dltech/atlas-sdk/store`, `@dltech/atlas-sdk/store/sqlite`, `@dltech/atlas-sdk/store/postgres` and `@dltech/atlas-sdk/testing`.
The npm package renames them to `@byatlas/agent-sdk`.

## Capabilities

### Models

`model` is a Vercel AI SDK model (`LanguageModelV4`), a core `ModelPort`, a Vercel AI Gateway model id, or a function the SDK
calls before every model step. A changed answer takes effect on the next step: swap mid-turn or
between turns by changing your own state.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })
const result = await agent.send('What is the capital of France?')
```

Pass a model id string to skip the provider package: `createAgent({ model: 'anthropic/claude-opus-4.5' })`
runs through the Vercel AI Gateway. A gateway turn prices itself from the charge the gateway reports,
so `result.spend.source` is `ESpendSource.Gateway`. [Gateway options](./docs/models.md#gateway-reporting-and-routing) such as
`user` and `tags` go in `providerOptions`.

The provider reads its own credentials. Use [model middleware](docs/models.md#keys-and-settings) for generation settings such as temperature and output-token limits. The SDK reads the provider and model id for analytics, and reuses
the built port while the model object is unchanged. `ModelPort` and the types its `step` needs are
re-exported, so you can subclass your own port.

### Artifact AI credentials

An artifact worker gets its owner's provider credential as a plain env var, never a baked key. `artifactModel` builds an AI SDK model from that string, so OAuth plan shaping works without your own provider code:

```ts
import { artifactModel } from '@byatlas/agent-sdk'

const model = artifactModel({
  provider: 'anthropic',
  kind: 'oauth',
  token: env.CLAUDE_TOKEN,
  model: 'claude-sonnet-4-5',
})
```

`token` is the value of a name the artifact's `artifact.json` declared under `ai.env`. Atlas keeps it current, so the helper never refreshes or rotates. For `openai:oauth`, pass `accountId: env.CODEX_TOKEN_ACCOUNT_ID`. An API-key user reads the string directly: `createGateway({ apiKey: env.AI_GATEWAY_API_KEY })`. See [Artifact AI credentials](./docs/models.md#artifact-ai-credentials).

### Run an agent

- `createAgent(options)` returns an `Agent`. Only `model` is required in `CreateAgentOptions`.
  The default `threadId` is `main`. The default `cwd` is `process.cwd()`. A long thread is compacted by default; set `compaction` to tune it, `compaction: false` to turn it off, or `contextRelief` to replace it.
- `agent.send(input)` accepts text or a `SendInput` object with [optional attachments](docs/conversations.md#send-an-image-or-a-file). It runs a turn when idle, or steers the running turn at its
  next step. It resolves to a `TurnResult`: the `TurnOutcome` plus `text`, the final assistant text
  when the turn completed, and `spend`, the usage when known. `spend` sums every run and model call
  of the turn, and is absent only when no model call happened. It can also include validated `output` and a `stopReason`. `lane` selects `ELane.Operator`, `ELane.Agent`, `ELane.Notice` or `ELane.Untrusted`. `from` names the sender, the notice kind or the untrusted source.
- `await agent.pause()` suspends the turn for `resume()`. `await agent.stop()` cancels it and ends the sandbox session, and the next tool call opens one again. Both wait for the active worker to release ownership. `await agent.close()` ends the sandbox session for good, so a closed session does not open again. `agent.interrupt()` only sends the abort signal.
- `agent.status()` returns `AgentStatus` with `status` (`EAgentStatus`), `pendingInputs`, and `callId`, `stopReason` or `failure` when applicable. A monitor can use `runtime.status(threadId)` with SQLite or PostgreSQL without configuring a model. `agent.snapshot()` returns the status and the rows of the thread in one call, and writes nothing. [Lifecycle guide](docs/durable.md#pause-stop-or-check-a-thread).
- Custom runtimes can implement `inspect` for a read-only `RuntimeSnapshot` and lease methods `readMark` and `mark` for fenced `LifecycleMark` storage. Without these, active and settlement state are local to the agent.
- `agent.on(kind, listener)` subscribes to one event kind; `agent.events()` is an async iterator
  that never ends on its own. `agent.history()` reads the stored log; `agent.lastText()` returns the
  text of the last assistant message in the thread, or `undefined`.

### Events

The event union is the agent package's `AgentOutputEvent` (`step-start`, `chunk`, `step-end`,
`tool-output`, `retrying`), plus `{ type: 'event', event }` (one core `Event` as it is appended) and
`{ type: 'turn-end', outcome }` (the `TurnOutcome`). Every turn emits exactly one `turn-end`, whatever
its outcome, before `send` settles. A `RuntimeBusyError` is admission rejection, so a turn that never
took the thread's lease emits none; any other lease failure emits one failed `turn-end`.
`agent.on(kind, listener)` is typed by
`AgentEvent['type']`, so the listener receives the narrow member for its kind.

### Stores

- `createAgent` uses `inMemoryStore()` by default. To keep a log elsewhere, implement `EventStore`.
  `load(threadId)` reads the rows in order. `append({ threadId, events })` adds `StoredEvent` rows for that thread.
- `fileStore(directory)` writes one JSONL file per thread. A second agent over the same directory
  with the same `threadId` can read prior turns, but there is no durable input queue or exclusive writer. A row that does not parse as a core event is skipped.

### Tools and plugins

- Pass an AI SDK `ToolSet` or an array of `ToolDefinition` instances in `tools`.
  The SDK assigns `EToolEffect.Destructive` to AI SDK tools and treats their file paths as unknown.
  It sends string results directly and converts other results to JSON, with a string fallback if conversion throws.
  A missing `execute` or a thrown error gives a failed result.
- A `ToolDefinition` with `deferred: true` becomes available one step after the model selects it with `tool_search`.
- Pass `definePlugin` plugins in `plugins`. Only the pod slot is used: its tools, hooks and prompt
  fragments. A plugin tool that reaches for the daemon or control plane (`ctx.call`, `ctx.view`)
  fails with `SdkUnsupportedError` as a tool error result.
- [Compose a coding agent](docs/plugins.md#ready-made-plugins) with `codingAgentPlugin()` for Atlas coding guidance, `instructionsPlugin({ root })` for `AGENTS.md` and `skillsPlugin({ directories })` for `SKILL.md` and bundled files. Supply a read-only [`WorkspaceFiles` adapter](docs/workspace-files.md) as `files` to use a different filesystem.
- [`await mcpPlugin({ servers })`](docs/mcp.md) connects to Streamable HTTP and stdio servers, and takes an [`McpClient`](docs/mcp.md#5-bring-a-client-or-a-tool-set) or a `client.tools()` result you already made. [`subscriptionsPlugin({ adapters })`](docs/subscriptions.md) exposes your [event sources](docs/subscription-adapter.md) through the same `subscription` tool as Atlas Cloud. Call `close()` on the `mcpPlugin` and `subscriptionsPlugin` results in `finally`. You own credentials and access checks.
- `webPlugin(options?)` is a ready plugin with the `web_search` and `web_fetch` tools. Pass
  `{ jinaKey: () => process.env.JINA_API_KEY }` to use a Jina key.
- `defineSdkPlugin({ name, tools?(ctx), hooks?(ctx), prompts?, events? })` builds a full `Plugin`
  with the other slots empty, so a tool, a hook and a prompt fragment need no slot boilerplate. A
  plugin that appends its own event type declares it in `events` and calls `ctx.append`; an event
  type no plugin declares is rejected with `SdkEventNotDeclaredError`.
- `EStage`, `PromptFragment` and `PromptContext` are re-exported, so a plugin's `hooks` and
  `prompts` name no `@dltech/*` package.
- `@byatlas/agent-sdk/tools` ships plain AI SDK tools: `fileTools({ root })` (read, grep, glob,
  write, edit, multi_edit, every path kept inside `root`) and `bashTool({ cwd, timeoutMs?, env? })`.
  Pass them in `tools` like any other AI SDK tool.

### Recover a thread

- Set `runtime` instead of `store` for a durable inbox and one writer per thread. `sqliteRuntime(path)` uses Bun or Node 22.13+. `postgresRuntime({ db })` takes a caller-owned `pg.Pool`. See [Durable agents](docs/durable.md) for startup, concurrency and recovery.
- `agent.enqueue(input)` rejects without a runtime. With a runtime it persists an input and answers its id, without running a turn. A worker calls `agent.resume()` with no new prompt. It continues outstanding work, drains queued inputs or returns `ETurnStatus.Idle` if there is nothing to do.
- `agent.enqueue(input, { idempotencyKey })` protects a durable producer against repeated delivery. The original receipt survives consumption. A different payload for the same thread and key throws `IdempotencyConflictError`. Without a key every delivery is new.
- Both SQL runtimes support `discover({ after, limit })` for recovery workers and `readOutput({ threadId, output, runId? })` to read a validated reply without another model call. Follow the cursor even when a page is empty. See the [background worker](docs/background-job.md).
- `@byatlas/agent-sdk/workflow` runs the same agent on the Workflow SDK. `agentWorkflow` and `startAgentWorkflow` drive one durable step per turn. `sendAgentApproval` answers a parked approval, and `sendAgentInput` adds a message to the inbox and wakes the run. It needs the optional `workflow@5` peer and the Workflow build step. See [Workflow SDK](docs/workflow.md).
- `@byatlas/agent-sdk/chat` connects a [Chat SDK](https://chat-sdk.dev/docs) bot to an Atlas agent. `chatAgent({ bot, agent })` maps each chat thread to a stable Atlas `threadId`, streams the reply with `thread.post`, and answers a pending approval from card buttons. Only the person who started the paused turn may answer it, unless you pass `authorizeApproval`. It needs the optional `chat@4` peer and a platform adapter. See [Answer Slack mentions](docs/chat.md).
- Both `resume()` and `send()` settle interrupted calls. The SDK can repeat a declared read. It reports an interrupted result for a dispatched write with no receipt. This does not guarantee exactly-once external effects.

### Control a turn

- `output` takes a Zod schema. The SDK adds a `final_answer` tool whose input is that schema, and a successful call ends the turn with a validated `result.output`. A turn that ends without one is asked again up to `outputRetries` times, then rejects with `SdkOutputError`.
- `maxSteps`, `maxCostUsd`, `timeoutMs` and `stopWhen` bound execution. Read `result.stopReason` for the limit reached. A cost limit needs a price on every step it measures: a gateway model reports its own charge, and another provider needs a price card (`SdkCostUnknownError` otherwise).
- `modelTimeoutMs`, `toolTimeoutMs` and `toolTimeouts` bound one call instead of the whole turn. A model call that runs past its limit fails with `SdkModelTimeoutError`; a tool timeout aborts the call's signal. `onActivity({ kind, tool? })` reports when a model call or a tool call starts (`EActivityKind`).
- `toolApproval` and AI SDK `needsApproval` can pause a turn. Call `agent.respondToApproval({ callId, approved })` to continue, including from another worker. `SdkApprovalError` rejects stale answers.
- `asAiSdkAgent(agent)` provides AI SDK 7 `generate` and `stream`, including `createAgentUIStreamResponse` support. Read `atlasResult.output` for validated output; await `atlasResult` on a stream. The AI SDK sees one outer step, with token totals for the Atlas run and the last recorded finish reason. An [approval continuation](docs/ai-sdk.md#approve-a-tool-call) streams the result or denial for the original tool call without replaying it.
- `restoreChat({ agent })` restores AI SDK UI messages, thread status and pending approval from committed history. A failed thread's status carries `failure.message`, and a typed result is the assistant message's `metadata.output` rather than a tool part. Use one authorized Atlas thread per conversation. [Web chat example](docs/web-chat.md).

### Extend the loop

Use `CreateAgentOptions['overrides']` to replace individual loop dependencies, such as `retry` or `trace`.
The SDK keeps its defaults for the other dependencies.

### Sub-agents

`subAgentsPlugin({ model, tools?, toolApproval?, systemPrompt?, maxSteps?, timeoutMs? })` adds `agent_spawn`. Each brief starts a fresh in-memory child thread in the background and returns a receipt. Children spawned in one step run together and wake the parent once, as a notice that carries their endings. The child gets no tools, plugins or permissions from the parent. Grant its tools explicitly. `close()` interrupts running children, refuses later spawns and delivers nothing after it. One plugin instance can serve several agents; each agent keeps its own children. [Coding agent example](examples/coding-agent.ts).

For persistent children, [build a custom tool](examples/sub-agent.ts). Reuse the child’s `threadId` and store to resume it.

### Telemetry

With `@opentelemetry/api` installed, each turn, model call and tool call is a GenAI span. No adapter
is needed. The AI SDK `telemetry` option also passes through. See [`docs/telemetry.md`](docs/telemetry.md).

### Analytics

Anonymous usage analytics are on by default and never carry prompt, message, tool or file
content. Opt out with `analytics: false`, `DO_NOT_TRACK=1` or `ATLAS_TELEMETRY_DISABLED=1`. The two
payloads, the never-sent list, the custom sink and the test-runner rule are in
[`docs/analytics.md`](docs/analytics.md).

### Build

`bun run build` produces `dist/` with `index.js` (ESM) and a bundled `index.d.ts`. All `@dltech/*`
code is inlined; only third-party runtime deps stay external. `bun run smoke` packs the tarball,
installs it in a temp directory, typechecks a strict consumer with `tsc --noEmit` and runs the
bundle under `node`.

## Limits

The known limits, and the workaround for each, are in [`docs/limits.md`](docs/limits.md).

## See also

- [The npm README introduction](npm-readme.md) is followed by the [quickstart](docs/getting-started.md) when the SDK is packed.
- [SDK guides](docs/README.md) cover coding agents, [turn controls](docs/controls.md), [Vercel AI SDK integration](docs/ai-sdk.md), [UI streams](docs/ui-stream.md), [tool-call rows](docs/tool-parts.md), [headless tool rows](docs/headless.md), [styled cards](docs/styled-cards.md), CI workers and [troubleshooting](docs/troubleshooting.md).
- [Cookbooks](docs/README.md#cookbooks) build one working program each, from a streaming chat to a CI investigation.
- [`examples/`](examples/) holds the complete example files the guides excerpt.

The packed package ships these guides, the generated `docs/reference*.md` pages and the linked examples, so an agent reads the documentation for the version it installed from `node_modules/@byatlas/agent-sdk`.

## Release

CI publishes `@byatlas/agent-sdk` after a merge to `main` passes `ci` and the packed files differ from npm.
It compares the files at the previous release version. Each release has an `sdk-vX.Y.Z` tag and npm provenance.

The same job then publishes the same build and version as `@trycompai/agent-sdk`, the Comp AI copy.

The version uses commit titles for the SDK and its workspace dependencies since the last tag.
`feat` increases the minor version. A breaking change increases the major version, or the minor version before 1.0.
Other releases increase the patch version.
