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

### Run an agent

- `createAgent({ model, systemPrompt?, tools?, plugins?, store?, threadId?, contextRelief?, cwd? })`
  returns an `Agent`. `model` is either `{ name, effort?, fast?, maxTokens?, apiKey?, credentials? }`
  (passed to `createAgentModel`) or a core `ModelPort`.
- `agent.send(text | { text })` runs a turn when idle, or steers the running turn at its next step.
  It resolves to a `TurnOutcome`.
- `agent.interrupt()` aborts the current turn with the operator stop reason. Queued steers resolve
  with the interrupted outcome.
- `agent.on(kind, listener)` subscribes to one event kind; `agent.events()` is an async iterator
  that never ends on its own. `agent.history()` reads the stored log.

### Events

`EAgentEvent` carries `step-start`, `text-delta`, `reasoning-delta`, `tool-input-delta`, `step-end`,
`tool-output`, `retrying`, `event` (one core `Event` as it is appended) and `turn-end` (the
`TurnOutcome`).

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

### Build

`bun run build` produces `dist/` with `index.js` (ESM), a bundled `index.d.ts` and a generated
`dist/package.json` that sets `types`/`exports.types`. All `@dltech/*` code is inlined; only
third-party runtime deps stay external. The declarations are emitted with `tsc -p
tsconfig.dts.json` into `dist/types` and bundled to `dist/index.d.ts` with rollup. `bun run smoke`
packs the tarball, installs it in a temp directory, typechecks a strict `consumer.ts` with `tsc
--noEmit` (`moduleResolution: nodenext`) and runs the bundle under `node`.
