# Tools

The model calls a tool by name and reads its result. Pass the tools in `createAgent({ model, tools })`.
Use the AI SDK `tool()` helper, or extend `SchemaTool` when you want full control.

Atlas, not the AI SDK, runs the loop. Every tool call is dispatched by Atlas, so limits, approvals,
recovery and the event stream see it. The AI SDK only describes the tool.

## Write a tool with `tool()`

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => ({ city, celsius: 18 }),
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { weather },
})
```

The record key is the name the model calls. The description and the input schema are what the
model sees.

`execute` receives the parsed input and a second argument with `toolCallId` and `abortSignal`.
Atlas passes the per-call idempotency key as `toolCallId`, an empty `messages` list and
`context: undefined`. Read anything else from the closure around the tool.

The result becomes model text by these rules:

| `execute` returns or throws | Model reads                                                        |
| --------------------------- | ------------------------------------------------------------------ |
| a string                    | The string as is.                                                  |
| any other value             | Its JSON; a value that will not stringify becomes `String(value)`. |
| throws                      | A failed `tool-result` whose message is the error.                 |

A tool with no `execute` returns a failed result: `"<name> has no execute function"`. Use Zod to validate the input before `execute`. Plain JSON Schema objects with `type`, `properties`, `anyOf` or `$schema` can describe the input to the model, but the adapter does not validate them. Don’t assume every AI SDK schema wrapper works like a Zod schema.

## Ask before a tool runs

Set `needsApproval` on an AI SDK tool, or `toolApproval` on `createAgent`:

```ts
const agent = createAgent({
  model,
  tools: {
    edit: tool({
      description: 'Edit one file.',
      inputSchema: z.object({ path: z.string(), find: z.string() }),
      needsApproval: true,
      execute: async ({ path, find }) => applyEdit({ path, find }),
    }),
  },
})

const asked = await agent.send('Update the version.')
if (asked.status === 'paused') {
  const approved = await askHuman(asked)
  await agent.respondToApproval({ callId: asked.callId, approved })
}
```

`needsApproval` may be a boolean or a function of `(input, { toolCallId })` that returns one. The
SDK `toolApproval` option takes `approved`, `denied` or `user-approval` for every tool or per tool,
a callback that returns one from `{ name, input, callId }`, or `true` to ask for every call.
`user-approval` ends the turn `paused` until you answer.

`toolApproval` is checked first. A decision there wins over the tool's `needsApproval`. When the
policy has no entry for that tool (`undefined`, `false`, or a record without the name), the SDK
falls back to the AI SDK tool's own `needsApproval`. A tool with neither configured runs without
asking. See [Events](./events.md#the-approval-lifecycle) for the record of an approval.

## Effects and repeating a call

The SDK adapts every AI SDK tool with the conservative effect `EToolEffect.Destructive` and the
path claim `TOUCHES_PATHS_IT_CANNOT_NAME`, because it cannot see what the tool does. Extend
`SchemaTool` to declare a narrower effect. Only declare `Read` for a tool that is safe to rerun.
Recovery may repeat a dispatched read if its result is missing. For a dispatched `Write` or
`Destructive` call with no result, it records an interrupted `tool-result` instead.

The SDK reuses recorded results. It passes a per-call idempotency key to `execute` as `toolCallId`.
If the model asks for the same write again, that new call has a different key. Use a stable
identifier for the underlying action at the destination, or check the outcome before approving
another write. See [Durable agents](./durable.md#what-happens-to-unfinished-tools).

## Prebuilt tools

`@byatlas/agent-sdk/tools` ships plain AI SDK tools you can pass as is. They use Node built-ins and
run in your process; there is no daemon.
- `fileTools({ root })` returns `read`, `grep`, `glob`, `write`, `edit` and `multi_edit`. Every path is
  resolved inside `root`; an absolute path, a `..` escape or a symlink that leaves the root throws
  `PathOutsideRootError`. `glob` is the exception: a pattern that points outside the root matches
  no files and does not throw.
  - `read({ path, offset?, limit? })` numbers the lines. `offset` is one-based, so line 1 is the
    first line. Omit it to start at line 1, and `limit` defaults to 2000 lines. When the file has
    more lines than the page, the result appends a note naming the next `offset`.
  - `grep({ pattern, path?, glob?, caseInsensitive?, context?, headLimit?, offset? })` searches with a
    JavaScript regular expression, keeps `path:line:text`, and defaults to `**/*` and 250 matches.
    Set `headLimit` to change the match limit and page with `offset`, which skips that many matches
    and is 0-based: `offset: 250` starts at match 251. When more matches remain, the result names
    the next `offset`.
  - `glob({ pattern, path? })` lists files under the root that match, such as `**/*.ts`.
  - `write({ path, content })` writes the whole file and creates the directories above it.
  - `edit({ path, oldString, newString, replaceAll? })` replaces one exact, unique string and fails
    when it is missing or appears more than once. `replaceAll: true` replaces every occurrence.
  - `multi_edit({ path, edits })` applies several `{ oldString, newString, replaceAll? }` edits to one
    file in order and writes once. If any edit fails, nothing is written.
- `bashTool({ cwd, timeoutMs?, env? })` returns a `ToolSet` with one entry, `bash`. It runs
  `bash -lc` in `cwd`, returns the exit code and the last 30,000 characters of output, and kills the
  process group on abort or after `timeoutMs` (120000 by default, 600000 at most). A timed-out
  command says it was killed and names `timeoutMs`. The model can pass `workdir`, which resolves
  against `cwd`; a missing directory, or one outside `cwd`, is reported with a reason. Background
  shells and live stdin are not available; the schema has no `background` or `input` field.

```ts
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'

const tools = {
  ...fileTools({ root: process.cwd() }),
  ...bashTool({ cwd: process.cwd(), timeoutMs: 30_000 }),
}
```

`cwd` is a starting directory, not a sandbox. A shell command runs with your process permissions; the `fileTools` root does not restrict it. Only expose the tools your application needs.

Both functions accept a provider such as `local(...)`, or a session from `createSandboxSession`, as `sandbox`, instead of `cwd` and `root`. The tools then run through the sandbox's `FileSystemPort` and `ProcessPort`. See [Run tools in a sandbox](./sandbox.md).

```ts
import { createSandboxSession, unprivileged } from '@byatlas/agent-sdk/sandbox'

const sandbox = createSandboxSession({
  provider: unprivileged({ uid: 1000, gid: 1000, workspaceRoot: '/srv/workspace' }),
  sessionId: 'main',
})
const tools = { ...fileTools({ sandbox }), ...bashTool({ sandbox }) }
```

Both factories return a `ToolSet` of AI SDK tools, so the loop treats every call as `Destructive`
with unnamed paths, including `read`. Recovery will not replay a `read` whose result is missing.
Wrap the same work in a `SchemaTool` when you need a `Read` effect.

## Full control with `SchemaTool`

Extend `SchemaTool` when you need to set the effect, the path claim, or the exact model text.

```ts
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const countSchema = z.object({ text: z.string() }).strict()

class CountTool extends SchemaTool<typeof countSchema> {
  readonly name = 'count'
  readonly description = 'Count the words in a text.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = countSchema
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(args: ToolRun<typeof countSchema>): Promise<ToolOutcome> {
    const words = args.input.text.trim().split(/\s+/).length
    return { ok: true, output: { words }, modelText: `${words} words` }
  }
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: [new CountTool()],
})
```

Pass an array of `ToolDefinition` instances for this form. The name and the description are what
the model sees. Use one form per `tools` value: a `ToolSet` record or a `ToolDefinition` array, not
both. `SchemaTool` validates the input with Zod and turns a failure into a failed result the model
can correct on its next step.

## Tool members

| Member        | Kind             | Use it for                                                      |
| ------------- | ---------------- | --------------------------------------------------------------- |
| `name`        | `string`         | The name the model calls.                                       |
| `description` | `string`         | What the tool does. The model reads it.                         |
| `effect`      | `EToolEffect`    | `Read`, `Write` or `Destructive`. States what the tool changes. |
| `inputSchema` | zod schema       | The input the model must produce.                               |
| `pathFields`  | `PathFieldClaim` | `TAKES_NO_PATHS` for a tool that touches no files.              |
| `run`         | method           | Runs the call. Receives `ToolRun` and returns `ToolOutcome`.    |

`TAKES_NO_PATHS` marks a tool that reads and writes no files. A tool that touches files declares
its path fields instead, so the host can apply policy.

A host that classifies risk can read more optional claims. They are absent from a plain
`SchemaTool` unless you add them:

| Member                   | Use it for                                                                    |
| ------------------------ | ----------------------------------------------------------------------------- |
| `claimsDeeds`            | The deeds the call performs, for host approval policy.                        |
| `isConcurrencySafe`      | Return `true` from a parsed input to let this call run beside other calls.    |
| `revealsWholeFile`       | Whether the result gave the model a whole file.                               |
| `revealsLinesOf`         | The files whose lines the result showed the model.                            |
| `cloudSettingsChangedBy` | The Cloud settings a successful call changed, so the host reloads dependants. |

An in-process agent does not need these. The loop still uses `effect` and `pathFields` for
recovery, concurrency and policy.

## ToolRun

`run` receives a `ToolRun` with the parsed input and the turn it belongs to.

| Field              | Use it for                                                                          |
| ------------------ | ----------------------------------------------------------------------------------- |
| `input`            | The parsed input.                                                                   |
| `signal`           | Aborts on interrupt, stop, timeout or handoff.                                      |
| `idempotencyKey`   | `runId:callId`; stable when the loop retries this call.                             |
| `projectDirectory` | The agent's working directory.                                                      |
| `homeDirectory`    | The home directory, when known.                                                     |
| `activeWorktree`   | The worktree the turn is in, when one was entered.                                  |
| `threadId`         | The thread the call belongs to.                                                     |
| `onOutput`         | Stream a `{ stream: 'stdout' \| 'stderr', text }` chunk to `tool-output` listeners. |
| `threadRequest`    | Ask the host for the assembled thread and its tools for a nested model call.        |

## ToolOutcome

Return one of these shapes from `run`.

| Shape                                 | Result                                               |
| ------------------------------------- | ---------------------------------------------------- |
| `{ ok: true, output, modelText }`     | Success. `modelText` is what the model reads.        |
| `{ ok: false, reason }`               | Failure. `reason` is the error text the model reads. |
| `{ ok: false, parked: true, reason }` | The call waits for a result from outside the turn.   |

`output` is the value in the stored `tool-result` event. `modelText` is the text that goes back to
the model, so you can send a short summary and keep the full value in `output`.

A successful outcome can carry more:

| Field             | Use it for                                                                |
| ----------------- | ------------------------------------------------------------------------- |
| `envelope`        | Tags `modelText` with its lane and source, so the model knows its origin. |
| `modelParts`      | Content parts, such as images, sent instead of `modelText`.               |
| `discoveredTools` | Names that `tool_search` made callable; set by the built-in search tool.  |
| `usage`           | Tokens a nested model call spent, kept on the `tool-result` row.          |
| `spanDetail`      | Names, ids and counts for tracing. Never sent to the model.               |

## Deferred tools

A deferred tool stays hidden from the model until the model calls `tool_search`. Set
`deferred = true` on a `ToolDefinition` subclass and the SDK adds the search tool and lists the
deferred tools to the model:

```ts
class HiddenTool extends SchemaTool<typeof emptySchema> {
  readonly deferred = true as const
  // ...
}
```

`TOOL_SEARCH_NAME` is the name the model calls (`tool_search`). Its input is `{ query }`. It ranks
matches on the tool name and description, returns at most five, and lists every deferred tool by
server when nothing matches. `discoveredTools` on its result names what became callable on the next
step. Deferred input from a model that had no schema for the call is typed back from the JSON
schema, so booleans and numbers do not arrive as strings.

An AI SDK tool has no `deferred` field; pass a `ToolDefinition` to defer a tool. A rewound
`tool_search` result is not excluded from selection; see [Limits](./limits.md).

## Abort

`ToolRun.signal` aborts when the turn is interrupted, stopped or handed off. Pass it to your work,
or check it before a slow step. An AI SDK tool receives the same signal as `abortSignal`. A call the
loop never dispatched gets a `tool-denied` row with `interrupted: true`. A dispatched call may still
finish and record its result with `interrupted: true`; the model reads that row on resume. Do not
assume an aborted call left no trace, and check external state before repeating a write.

## Watch a tool run

Two record rows describe every call in `history()` and on `on('event')`: `tool-called` has the name
and input, and `tool-result` has `modelText`, `output` or `error`. A call that asks a person adds
`approval-requested` and `approval-answered`; a call the loop never ran adds `tool-denied`. A
parked call adds `tool-parked`.

`tool-output` is separate: it streams `{ callId, stream, text }` while a `SchemaTool` writes to
`onOutput`. It is live only. [Events](./events.md#the-event-types) lists every kind.

---

Examples: [`examples/custom-tool.ts`](../examples/custom-tool.ts) ·
[`examples/prebuilt-tools.ts`](../examples/prebuilt-tools.ts) ·
[`examples/deferred-tools.ts`](../examples/deferred-tools.ts) ·
[`examples/tool-progress.ts`](../examples/tool-progress.ts)
