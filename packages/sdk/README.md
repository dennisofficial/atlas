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
- The model adapters: `@dltech/atlas-model-runtime`.
- The plugin contract and slot composition: `@dltech/atlas-plugin-sdk`.
- The daemon-backed standard tools the pod uses: they live in `apps/api`. The SDK ships its own
  lightweight `@byatlas/agent-sdk/tools` over Node built-ins instead.

## Entry points

| Import                     | Use it for                                            |
| -------------------------- | ----------------------------------------------------- |
| `@byatlas/agent-sdk`       | `createAgent`, stores, events, plugins and the types. |
| `@byatlas/agent-sdk/tools` | Prebuilt AI SDK tools: `fileTools` and `bashTool`.    |

The workspace names are `@dltech/atlas-sdk` and `@dltech/atlas-sdk/tools`; the npm package renames
them to `@byatlas/agent-sdk`.

## Capabilities

### Models

`model` is a Vercel AI SDK model (`LanguageModelV4`), a core `ModelPort`, or a function the SDK
calls before every model step. A changed answer takes effect on the next step: swap mid-turn or
between turns by changing your own state.

```ts
import { anthropic } from '@ai-sdk/anthropic'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })
```

Keys, provider settings and output limits are configured on the AI SDK provider itself; it reads
its own environment variables. The SDK runs the model through its `AiSdkModelPort`, reads its
provider and model id for analytics, and reuses the built port while the model object is unchanged.
`ModelPort` and the types its `step` needs are re-exported, so you can subclass your own port.

### Run an agent

- `createAgent({ model, systemPrompt?, tools?, plugins?, store?, threadId?, contextRelief?, overrides?, cwd?, analytics? })`
  returns an `Agent`. `model` is a Vercel AI SDK model, a core `ModelPort`, or a function
  returning either.
- `agent.send(text | { text, lane?, from? })` runs a turn when idle, or steers the running turn at its
  next step. It resolves to a `TurnResult`: the `TurnOutcome` plus `text`, the final assistant text
  when the turn completed, and `spend`, the turn's cost. `lane` places the message in the `user`,
  `agent`, `notice` or `untrusted` lane; a changed `from` names the sender, the notice kind or the
  untrusted source.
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

- Pass `tools` as an AI SDK `ToolSet` record (`{ weather: tool({ description, inputSchema, execute }) }`) or an array of `ToolDefinition`s. An AI SDK tool gets the conservative `EToolEffect.Destructive` and the `TOUCHES_PATHS_IT_CANNOT_NAME` claim; a string result is the model text, any other value becomes JSON, and a thrown error becomes a failed result. A `ToolDefinition` with `deferred: true` stays undeclared until the model calls `tool_search`, then becomes callable on the next step.
- Pass `definePlugin` plugins in `plugins`. Only the pod slot is used: its tools, hooks and prompt
  fragments. A plugin tool that reaches for the daemon or control plane (`ctx.call`, `ctx.view`)
  fails with `SdkUnsupportedError` as a tool error result.
- `webPlugin(options?)` is a ready plugin with the `web_search` and `web_fetch` tools. Pass
  `{ jinaKey: () => process.env.JINA_API_KEY }` to use a Jina key.
- `defineSdkPlugin({ name, tools?(ctx), hooks?(ctx), prompts?, events? })` builds a full `Plugin`
  with the other slots empty, so a tool, a hook and a prompt fragment need no slot boilerplate. A
  plugin that appends its own event type declares it in `events` and calls `ctx.append`; an event
  type no plugin declares is rejected with `SdkEventNotDeclaredError`.
- `EStage`, `PromptFragment` and `PromptContext` are re-exported, so a plugin's `hooks` and
  `prompts` name no `@dltech/*` package.
- `@byatlas/agent-sdk/tools` ships plain AI SDK tools: `fileTools({ root })` (read, grep, glob,
  write, edit, every path kept inside `root`) and `bashTool({ cwd, timeoutMs?, env? })`. Pass them in
  `tools` like any other AI SDK tool.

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

Anonymous usage analytics are on by default and never carry prompt, message, tool or file
content. Opt out with `analytics: false`, `DO_NOT_TRACK=1` or `ATLAS_TELEMETRY_DISABLED=1`. The two
payloads, the never-sent list, the custom sink and the test-runner rule are in
[`docs/analytics.md`](docs/analytics.md).

### Build

`bun run build` produces `dist/` with `index.js` (ESM), a bundled `index.d.ts` and a generated
`dist/package.json` that sets `types`/`exports.types`. All `@dltech/*` code is inlined; only
third-party runtime deps stay external. The declarations are emitted with `tsc -p
tsconfig.dts.json` into `dist/types` and bundled to `dist/index.d.ts` with rollup. `bun run smoke`
packs the tarball, installs it in a temp directory, typechecks a strict `consumer.ts` with `tsc
--noEmit` (`moduleResolution: nodenext`) and runs the bundle under `node`.

## Limits

The known limits, and the workaround for each, are in [`docs/limits.md`](docs/limits.md).

## See also

- [The npm README](npm-readme.md) is the page a developer sees on npm.
- [`docs/`](docs/) has one task-first guide per topic, each with a runnable example.
- [`examples/`](examples/) holds the complete example files the guides excerpt.

## Release

CI publishes `@byatlas/agent-sdk` on its own. After each merge to `main`, once the required `ci`
check passes, the `sdk-release` job rebuilds the last release's version from the new commit. It
packs that build and compares it with the package on npm. When every file matches byte for byte,
nothing the SDK ships changed and the job publishes nothing. When a file differs, the job builds
the new version and publishes it. The version comes from the commit titles since the last `sdk-v*`
tag: `feat` bumps the minor, `fix` and anything else bump the patch, and `!` is breaking. Each
publish is tagged `sdk-vX.Y.Z`, and the tag is the base for the next version.

Publishing uses npm trusted publishing: the job runs on a GitHub-hosted runner with
`id-token: write` and publishes with the npm CLI from a copy of `dist/`, so no npm token is stored
in CI and provenance is attached automatically. `bun run build && bun run smoke` runs in the
`check` job, so a broken bundle fails before merge.
