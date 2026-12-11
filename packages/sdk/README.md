# @dltech/atlas-sdk

The public in-process SDK. It runs Atlas's agent loop (`LoopTurnRunner`) inside the caller's
process, with no control plane, Postgres, pod or daemon, behind a small `createAgent` API. It also
builds an npm-publishable bundle that runs under plain Node 20+ and Bun. The published npm name is
`@byatlas/agent-sdk`; the workspace package is `@dltech/atlas-sdk`.

## Owns

- `createAgent`, the facade that builds a record, a steering intake, tools, plugins, a prompt, an
  event stream and a turn loop from a plain options object.
- The event stores: `inMemoryStore` and `fileStore` (one append-only JSONL file per thread).
- The public event stream: typed deltas, record events and a `turn-end` outcome over `on` and an
  async iterator.
- The npm build: a self-contained ESM bundle with all `@dltech/*` code inlined.

## Does not own

- The loop itself, its retries, dispatch and outcomes: `@dltech/atlas-agent`.
- The model adapters: `@dltech/atlas-model-runtime` (`createAgentModel`).
- The plugin contract and slot composition: `@dltech/atlas-plugin-sdk`.
- Standard local tools (read/write/edit/bash): they live in `apps/api` over a daemon.

## Entry points

| Import               | Use it for                                            |
| -------------------- | ----------------------------------------------------- |
| `@byatlas/agent-sdk` | `createAgent`, stores, events, plugins and the types. |

## Capabilities

### Switch models and credentials

`model` is a model, a `ModelPort`, or a function the SDK calls before every model step. Auth lives
with the model: each answer carries the credential for the provider in its `name`. A changed answer
takes effect on the next step: swap mid-turn or between turns by changing your own state.

```ts
const agent = createAgent({
  model: () =>
    useFast
      ? { name: 'anthropic/claude-haiku-4-5', auth: { apiKey: haikuKey } }
      : { name: 'anthropic/claude-opus-4-5', auth: { apiKey: opusKey } },
})
```

An unchanged model answer reuses the built port (keyed by name, effort, fast and maxTokens); auth is
not part of that key, so a changed key reaches the next request without rebuilding the port. A
returned `ModelPort` is used as is. An answer with no `auth` falls back to the provider's env var; a
missing env var throws `MissingCredentialsError`, naming the provider and the variable, at the first
model call for that provider.

`auth` forms, on the model answer:

| Value                              | Use it for                                         |
| ---------------------------------- | -------------------------------------------------- |
| `{ apiKey: 'sk-...' }`             | A provider API key.                                |
| `{ accessToken: 'oat-...' }`       | A plan OAuth token, used as is.                    |
| `{ accessToken: async () => tok }` | A plan token that may refresh; refetched on a 401. |
| a core `CredentialPort`            | Full control, such as account rotation.            |

```ts
createAgent({
  model: { name: 'anthropic/claude-opus-4-5', auth: { apiKey: process.env.ANTHROPIC_API_KEY } },
})
```


An `OauthToken` is `{ accessToken, expiresAt?, providerAccountId? }`. `expiresAt` (an ISO string)
caches the token until it passes; a refused token is dropped so the next read calls the function again.
`providerAccountId` is the provider account (ChatGPT needs it). The env fallback reads
`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `INFERENCE_API_KEY` or
`AI_GATEWAY_API_KEY` by provider.

Plan tokens are meant for the vendors' own CLIs. Check the provider's terms before you use one.

### Custom providers

Any Vercel AI SDK model works: pass the model object the provider returns, directly or from a
function. `createAgent({ model: mistral('mistral-large-latest') })`, or
`model: () => createOpenAICompatible({ ... })('my-model')`.

```ts
import { mistral } from '@ai-sdk/mistral'

const agent = createAgent({ model: mistral('mistral-large-latest') })
```

The SDK runs the model through its `AiSdkModelPort` and reads its provider and model id for
analytics. Auth, effort and max tokens do not apply here: configure those on the AI SDK model
itself, such as with provider settings or `wrapLanguageModel` and `defaultSettingsMiddleware`.
The built-in `{ name }` form is what adds Atlas extras: the effort ladder, plan OAuth, fast mode
and catalogue context windows.

### Run an agent

- `createAgent({ model, systemPrompt?, tools?, plugins?, store?, threadId?, contextRelief?, overrides?, cwd?, analytics? })`
  returns an `Agent`. `model` is `{ name, auth?, effort?, fast?, maxTokens? }` (mapped onto
  `createAgentModel`), a Vercel AI SDK model, a core `ModelPort`, or a function returning any of
  them.
- `agent.send(text | { text })` runs a turn when idle, or steers the running turn at its next step.
  It resolves to a `TurnOutcome`.
- `agent.interrupt()` aborts the current turn with the operator stop reason. Queued steers resolve
  with the interrupted outcome.
- `agent.on(kind, listener)` subscribes to one event kind; `agent.events()` is an async iterator
  that never ends on its own. `agent.history()` reads the stored log; `agent.lastText()` returns the
  text of the last assistant message in the thread, or `undefined`.

### Events

The event union is the agent package's `AgentOutputEvent` (`step-start`, `chunk`, `step-end`,
`tool-output`, `retrying`), plus `{ type: 'event', event }` (one core `Event` as it is appended) and
`{ type: 'turn-end', outcome }` (the `TurnOutcome`). `agent.on(kind, listener)` is typed by
`AgentEvent['type']`, so the listener receives the narrow member for its kind.

### Stores

- `inMemoryStore()` keeps the log in memory.
- `fileStore(directory)` writes one JSONL file per thread. A second agent over the same directory
  with the same `threadId` resumes the thread. A row that does not parse as a core event is skipped.

### Tools and plugins

- Pass `ToolDefinition`s in `tools`. A tool with `deferred: true` stays undeclared until the model
  calls `tool_search`, then becomes callable on the next step.
- Pass `definePlugin` plugins in `plugins`. Only the pod slot is used: its tools, hooks and prompt
  fragments. A plugin tool that reaches for the daemon or control plane (`ctx.call`, `ctx.view`)
  fails with `SdkUnsupportedError` as a tool error result.
- `webPlugin({ jinaKey? })` is a ready plugin with `web_search` and `web_fetch`.
- `defineSdkPlugin({ name, tools?(ctx), hooks?(ctx), prompts?, events? })` builds a full `Plugin`
  with the other slots empty, so a tool, a hook and a prompt fragment need no slot boilerplate. A
  plugin that appends its own event type declares it in `events` and calls `ctx.append`; an event
  type no plugin declares is rejected with `SdkEventNotDeclaredError`.

### Extend the loop

`overrides` replaces individual loop dependencies; each is spread into the runner last, so it wins
over the SDK default. The names and the types a caller needs are re-exported:

```ts
createAgent({
  model,
  overrides: { retry, normalizeFailure, watchLoop, applyLoopCut, onChunk, spend, trace, logPort },
})
```

### Sub-agents

There are no built-in sub-agents; build one as a tool. The tool creates a child `createAgent` with
the same store and its own `threadId`, forwards the tool signal to `child.interrupt()`, and returns
the child's last message:

```ts
class DelegateTool extends SchemaTool<typeof taskSchema> {
  readonly name = 'delegate'
  readonly description = 'runs a child agent and returns its last message'
  readonly effect = EToolEffect.Read
  readonly inputSchema = taskSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly store: EventStore) {
    super()
  }

  protected override async run(args: ToolRun<typeof taskSchema>): Promise<ToolOutcome> {
    const child = createAgent({
      model: childModel,
      store: this.store,
      threadId: `child-${args.idempotencyKey}`,
    })
    const onAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', onAbort, { once: true })
    try {
      await child.send(args.input.task)
      const text = await child.lastText()
      return { ok: true, output: text ?? null, modelText: text ?? '' }
    } finally {
      args.signal.removeEventListener('abort', onAbort)
    }
  }
}
```

The child shares the store, so its history is durable and resumable; giving it its own tools and
model is a normal `createAgent` call.

### Analytics

Anonymous usage analytics are on by default. They go to the Atlas PostHog project, keyed by one
random UUID per process (shared by every agent in it, unless you set `distinctId`). Nothing there
identifies a person or a machine. Every event also carries `atlas_version` (the SDK version) and
`surface: 'sdk'`, and PostHog builds no person profile for it.

Two events are sent:
- `sdk agent created` — `sdkVersion`, `runtime` (`node` or `bun`), `runtimeVersion`, `os`, `arch`,
  `toolCount`, `pluginNames` (the SDK's own built-in plugin names, such as `web`),
  `customPluginCount` (how many plugins you passed that the SDK did not ship), `storeKind`.
- `sdk turn ended` — `sdkVersion`, `status`, `providerId`, `modelId`, `steps`, `toolCalls`,
  `durationMs`, `inputTokens`, `outputTokens`, `cacheReadTokens`, and `failureKind` on a failed
  turn.

Never sent: prompts, message text, tool names or inputs or outputs, file paths, the working
directory, thread ids, error messages or credentials. Capture is fire-and-forget: it never throws
and never blocks or slows a turn, and a PostHog failure is swallowed. A short script that runs one
turn exits on its own within a second of the last turn.

Three ways to opt out:
- `createAgent({ model, analytics: false })`.
- Set `DO_NOT_TRACK=1` (the cross-tool convention).
- Set `ATLAS_TELEMETRY_DISABLED=1`.

The two env vars win over the default sink; an explicit `ProductAnalytics` you pass as `analytics`
replaces the sink and is used even when an env opt-out is set. `analytics: { distinctId }` sets the
distinct id on the default sink. Analytics are also off under the repo's test-runner signal
(`NODE_ENV=test` or `ATLAS_TESTING=1`), so a spec never reaches PostHog.

### Build

`bun run build` produces `dist/` with `index.js` (ESM), a bundled `index.d.ts` and a generated
`dist/package.json` that sets `types`/`exports.types`. All `@dltech/*` code is inlined; only
third-party runtime deps stay external. The declarations are emitted with `tsc -p
tsconfig.dts.json` into `dist/types` and bundled to `dist/index.d.ts` with rollup. `bun run smoke`
packs the tarball, installs it in a temp directory, typechecks a strict `consumer.ts` with `tsc
--noEmit` (`moduleResolution: nodenext`) and runs the bundle under `node`.

## Limits

- No built-in compaction: pass `contextRelief` to supply one.
- No built-in sub-agents: build them as tools, as in [Sub-agents](#sub-agents).
- Plugins run only their pod slot. A member that needs the daemon or control plane (`call`,
  `control`, `messages`, `classifier`, `sessions`, `worktrees`, `analytics`, `resources`, `view`,
  `onDaemonEvent`) throws `SdkUnsupportedError`.
- Rewound `tool_search` results are not excluded from tool selection.
- `interrupt()` drops steers that were not yet taken in; their `send` resolves with the interrupted
  outcome and they do not replay on a later turn.
